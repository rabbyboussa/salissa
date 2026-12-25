import { HttpStatus, Inject, Injectable } from '@nestjs/common';
import { domainError } from '../../common/http-errors';
import { PrismaService } from '../../infrastructure/prisma/prisma.service';
import type { EventResult } from '../intakes/intakes.types';
import { IntakesService } from '../intakes/intakes.service';
import { NEUTRAL_REMINDER, NotificationsService } from '../notifications/notifications.service';
import { UsersService } from '../users/users.service';
import { CareService } from './care.service';
import { buildDashboard, type DashboardSummary } from './domain/dashboard';

const NUDGE_MIN_INTERVAL_MIN = 10;

export interface PatientDashboard {
  patientFirstName: string;
  /** Pour le bouton « Appeler » (lien `tel:`). Réservé à un proche qui a le droit de voir les prises. */
  phone: string | null;
  timezone: string;
  now: string;
  summary: DashboardSummary;
}

/** Ce que voit un proche : seulement ce que le patient a autorisé, relu en base à chaque appel. */
@Injectable()
export class CareDashboardService {
  constructor(
    @Inject(PrismaService) private readonly prisma: PrismaService,
    @Inject(CareService) private readonly care: CareService,
    @Inject(IntakesService) private readonly intakes: IntakesService,
    @Inject(NotificationsService) private readonly notifications: NotificationsService,
    @Inject(UsersService) private readonly users: UsersService,
  ) {}

  async dashboard(
    caregiverId: string,
    patientId: string,
    now = new Date(),
  ): Promise<PatientDashboard> {
    await this.care.requireAccess(caregiverId, patientId, 'VIEW_INTAKES');
    const today = await this.intakes.today(patientId, now);
    await this.care.logAccess(patientId, caregiverId, 'DASHBOARD_VIEWED');
    const names = await this.users.firstNames([patientId]);
    return {
      patientFirstName: names.get(patientId) ?? '',
      phone: await this.users.getPhoneE164(patientId),
      timezone: today.timezone,
      now: now.toISOString(),
      summary: buildDashboard(today.items, now, today.timezone),
    };
  }

  /** « Je l'ai vue la prendre » : prise déclarée par le proche, distincte de celle du patient. */
  async declareTaken(
    caregiverId: string,
    patientId: string,
    intakeId: string,
    now = new Date(),
  ): Promise<EventResult> {
    await this.care.requireAccess(caregiverId, patientId, 'VIEW_INTAKES');
    const result = await this.intakes.declareByCaregiver(patientId, intakeId, caregiverId, now);
    await this.care.logAccess(patientId, caregiverId, 'INTAKE_DECLARED');
    return result;
  }

  /** « Envoyer un rappel » : notification neutre au patient, pas plus d'une toutes les 10 minutes par proche. */
  async nudge(caregiverId: string, patientId: string, now = new Date()): Promise<void> {
    await this.care.requireAccess(caregiverId, patientId, 'VIEW_INTAKES');
    const last = await this.prisma.careNudge.findFirst({
      where: { patientId, caregiverId },
      orderBy: { createdAt: 'desc' },
    });
    if (last && now.getTime() - last.createdAt.getTime() < NUDGE_MIN_INTERVAL_MIN * 60_000) {
      throw domainError(
        HttpStatus.TOO_MANY_REQUESTS,
        'nudge_too_soon',
        'Un rappel vient d’être envoyé. Patientez quelques minutes.',
      );
    }
    await this.prisma.careNudge.create({ data: { patientId, caregiverId, createdAt: now } });
    await this.notifications.notifyNeutral(patientId, { push: NEUTRAL_REMINDER });
    await this.care.logAccess(patientId, caregiverId, 'REMINDER_SENT');
  }
}
