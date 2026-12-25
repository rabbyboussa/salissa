import { HttpStatus, Inject, Injectable, Logger } from '@nestjs/common';
import { APP_CONFIG, type AppConfig } from '../../config/config.module';
import { domainError } from '../../common/http-errors';
import { PrismaService } from '../../infrastructure/prisma/prisma.service';
import { PUSH_PROVIDER, type PushProvider } from '../../infrastructure/providers/push.provider';
import { SMS_PROVIDER, type SmsProvider } from '../../infrastructure/providers/sms.provider';
import { ConsentsService } from '../consents/consents.service';
import { UsersService, type PatientSettings } from '../users/users.service';
import type { NotificationKind, NotificationStatus } from '../../generated/prisma/client';

/** Texte unique des SMS et des notifications neutres : aucun nom de médicament, aucune maladie. */
export const NEUTRAL_REMINDER = 'C’est l’heure de votre rappel Salissa.';
const NEUTRAL_RENEWAL = 'Vous avez un rappel Salissa à consulter.';

export interface ReminderRequest {
  userId: string;
  intakeId: string;
  kind: 'INTAKE_REMINDER' | 'INTAKE_REMINDER_2' | 'INTAKE_SMS';
  /** Nom affiché seulement si le patient l'a choisi, et jamais dans un SMS. */
  treatmentName: string;
  settings: PatientSettings;
}

@Injectable()
export class NotificationsService {
  private readonly logger = new Logger(NotificationsService.name);

  constructor(
    @Inject(PrismaService) private readonly prisma: PrismaService,
    @Inject(PUSH_PROVIDER) private readonly push: PushProvider,
    @Inject(SMS_PROVIDER) private readonly sms: SmsProvider,
    @Inject(ConsentsService) private readonly consents: ConsentsService,
    @Inject(UsersService) private readonly users: UsersService,
    @Inject(APP_CONFIG) private readonly config: AppConfig,
  ) {}

  // ── Abonnements aux notifications du navigateur ───────────────────────────

  publicKey(): string | null {
    return this.config.push.vapid?.publicKey ?? null;
  }

  async subscribe(
    userId: string,
    input: { endpoint: string; keys: { p256dh: string; auth: string } },
  ): Promise<void> {
    await this.prisma.pushSubscription.upsert({
      where: { endpoint: input.endpoint },
      create: {
        userId,
        endpoint: input.endpoint,
        p256dh: input.keys.p256dh,
        auth: input.keys.auth,
      },
      // Un même navigateur peut changer de compte : l'abonnement suit le dernier connecté.
      update: { userId, p256dh: input.keys.p256dh, auth: input.keys.auth },
    });
  }

  async unsubscribe(userId: string, endpoint: string): Promise<void> {
    await this.prisma.pushSubscription.deleteMany({ where: { userId, endpoint } });
  }

  // ── Réglages de rappel ────────────────────────────────────────────────────

  async reminderSettings(userId: string): Promise<PatientSettings> {
    const profile = await this.users.getPatientProfile(userId);
    if (!profile) throw domainError(HttpStatus.FORBIDDEN, 'forbidden', 'Accès refusé.');
    return profile;
  }

  async updateReminderSettings(
    userId: string,
    input: Partial<Omit<PatientSettings, 'timezone'>>,
  ): Promise<PatientSettings> {
    const current = await this.reminderSettings(userId);
    const next = { ...current, ...definedOnly(input) };
    const ordered =
      next.secondReminderAfterMin > 0 &&
      next.secondReminderAfterMin < next.smsAfterMin &&
      next.smsAfterMin < next.missedAfterMin &&
      next.missedAfterMin <= 240;
    if (!ordered) {
      throw domainError(
        HttpStatus.UNPROCESSABLE_ENTITY,
        'reminder_delays_invalid',
        'Les délais doivent aller en augmentant : deuxième rappel, SMS, puis prise non confirmée.',
      );
    }
    const { timezone: _timezone, ...changes } = next;
    void _timezone;
    return this.users.updateReminderSettings(userId, changes);
  }

  // ── Envois ────────────────────────────────────────────────────────────────

  /** Envoie un rappel de prise. N'échoue jamais : un envoi raté est consigné, la suite des rappels continue. */
  async sendIntakeReminder(request: ReminderRequest): Promise<void> {
    const channel = request.kind === 'INTAKE_SMS' ? 'SMS' : 'PUSH';
    const consent = await this.consents.current(request.userId);
    if (!consent.NOTIFICATIONS) {
      await this.record(request.userId, request.kind, channel, 'SKIPPED', {
        intakeId: request.intakeId,
      });
      return;
    }
    const status =
      channel === 'SMS'
        ? await this.deliverSms(request.userId, NEUTRAL_REMINDER)
        : await this.deliverPush(
            request.userId,
            request.settings.showNameInNotifications
              ? `C’est l’heure de votre rappel : ${request.treatmentName}`
              : NEUTRAL_REMINDER,
          );
    await this.record(request.userId, request.kind, channel, status, {
      intakeId: request.intakeId,
    });
  }

  async sendRenewalAlert(userId: string, treatmentId: string): Promise<void> {
    const consent = await this.consents.current(userId);
    const status: NotificationStatus = consent.NOTIFICATIONS
      ? await this.deliverPush(userId, NEUTRAL_RENEWAL)
      : 'SKIPPED';
    await this.record(userId, 'RENEWAL', 'PUSH', status, { treatmentId });
  }

  /**
   * Prévient une personne (proche, patient) avec un texte déjà neutre. Respecte son consentement aux notifications.
   * Renvoie le sort de chaque canal ; ne lève jamais d'erreur d'envoi. Rien n'est écrit dans `notifications` :
   * l'appelant garde sa propre trace (alerte, relance).
   */
  async notifyNeutral(
    userId: string,
    message: { push: string; sms?: string },
  ): Promise<{ push: NotificationStatus; sms: NotificationStatus }> {
    const consent = await this.consents.current(userId);
    if (!consent.NOTIFICATIONS) return { push: 'SKIPPED', sms: 'SKIPPED' };
    const push = await this.deliverPush(userId, message.push);
    const sms = message.sms ? await this.deliverSms(userId, message.sms) : 'SKIPPED';
    return { push, sms };
  }

  // ── Interne ───────────────────────────────────────────────────────────────

  private async deliverPush(userId: string, body: string): Promise<NotificationStatus> {
    const subscriptions = await this.prisma.pushSubscription.findMany({ where: { userId } });
    if (subscriptions.length === 0) return 'SKIPPED';
    let delivered = false;
    for (const sub of subscriptions) {
      const result = await this.push
        .send({
          subscription: { endpoint: sub.endpoint, keys: { p256dh: sub.p256dh, auth: sub.auth } },
          title: 'Salissa',
          body,
        })
        .catch(() => ({ delivered: false, gone: false }));
      if (result.delivered) delivered = true;
      if ('gone' in result && result.gone) {
        await this.prisma.pushSubscription.deleteMany({ where: { id: sub.id } });
      }
    }
    return delivered ? 'SENT' : 'FAILED';
  }

  private async deliverSms(userId: string, body: string): Promise<NotificationStatus> {
    const phone = await this.users.getPhoneE164(userId);
    if (!phone) return 'SKIPPED';
    try {
      await this.sms.send({ to: phone, body });
      return 'SENT';
    } catch {
      this.logger.warn('Envoi du SMS impossible');
      return 'FAILED';
    }
  }

  private async record(
    userId: string,
    kind: NotificationKind,
    channel: 'PUSH' | 'SMS',
    status: NotificationStatus,
    refs: { intakeId?: string; treatmentId?: string },
  ): Promise<void> {
    try {
      await this.prisma.notification.create({
        data: {
          userId,
          kind,
          channel,
          status,
          sentAt: status === 'SENT' ? new Date() : null,
          ...(refs.intakeId ? { intakeId: refs.intakeId } : {}),
          ...(refs.treatmentId ? { treatmentId: refs.treatmentId } : {}),
        },
      });
    } catch (error) {
      // Index unique (prise, type, canal) : déjà consigné, donc déjà traité.
      if ((error as { code?: string }).code !== 'P2002') throw error;
    }
  }
}

function definedOnly<T extends object>(value: T): Partial<T> {
  return Object.fromEntries(Object.entries(value).filter(([, v]) => v !== undefined)) as Partial<T>;
}
