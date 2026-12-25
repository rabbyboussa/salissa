import { HttpStatus, Inject, Injectable } from '@nestjs/common';
import { domainError } from '../../common/http-errors';
import { normalizePhone } from '../../common/phone';
import { FieldEncryptionService } from '../../common/security/field-encryption.service';
import { randomToken, sha256Hex } from '../../common/security/hashing.service';
import { RateLimitService } from '../../common/security/rate-limit.service';
import { APP_CONFIG, type AppConfig } from '../../config/config.module';
import { PrismaService } from '../../infrastructure/prisma/prisma.service';
import { TreatmentsService } from '../treatments/treatments.service';
import { UsersService } from '../users/users.service';
import type {
  ActivateCardDto,
  CardOptionsDto,
  ContactDto,
  HealthProfileDto,
} from './dto/emergency.dto';

const DOCTOR_PHONE_CONTEXT = 'health.doctor.phone';
const CONTACT_PHONE_CONTEXT = 'emergency.contact.phone';
const MAX_CONTACTS = 5;
const LOOKUPS_PER_MINUTE = 20;
const FAILED_LOOKUPS_PER_HOUR = 30;

export interface HealthProfileView {
  doctorName: string | null;
  doctorPhone: string | null;
  allergies: string | null;
}

export interface ContactView {
  id: string;
  name: string;
  relation: string | null;
  phone: string;
}

export interface CardState {
  active: boolean;
  expiresAt: string | null;
  activatedAt: string | null;
  showAllergies: boolean;
  showTreatments: boolean;
  showContacts: boolean;
  /** Nombre de lectures par un tiers et date de la dernière : le patient sait qui l'a ouverte, et quand. */
  views: { count: number; last: string | null };
}

/** Ce que voit celui qui scanne la carte : seulement ce que le patient a coché, prénom seul. */
export interface PublicCard {
  firstName: string;
  allergies: string | null;
  treatments: Array<{ name: string; dosageText: string }> | null;
  contacts: Array<{ name: string; relation: string | null; phone: string }> | null;
}

@Injectable()
export class EmergencyService {
  constructor(
    @Inject(PrismaService) private readonly prisma: PrismaService,
    @Inject(FieldEncryptionService) private readonly encryption: FieldEncryptionService,
    @Inject(RateLimitService) private readonly limits: RateLimitService,
    @Inject(UsersService) private readonly users: UsersService,
    @Inject(TreatmentsService) private readonly treatments: TreatmentsService,
    @Inject(APP_CONFIG) private readonly config: AppConfig,
  ) {}

  // ── Fiche santé ───────────────────────────────────────────────────────────

  async healthProfile(patientId: string): Promise<HealthProfileView> {
    const row = await this.prisma.healthProfile.findUnique({ where: { patientId } });
    return this.toProfile(row);
  }

  async setHealthProfile(patientId: string, dto: HealthProfileDto): Promise<HealthProfileView> {
    const data: {
      doctorName?: string | null;
      doctorPhoneEncrypted?: string | null;
      allergies?: string | null;
    } = {};
    if (dto.doctorName !== undefined) data.doctorName = dto.doctorName?.trim() || null;
    if (dto.allergies !== undefined) data.allergies = dto.allergies?.trim() || null;
    if (dto.doctorPhone !== undefined) {
      const text = dto.doctorPhone?.trim();
      if (!text) data.doctorPhoneEncrypted = null;
      else {
        const phone = normalizePhone(text, this.config.countryCallingCode);
        if (!phone) throw this.invalidPhone();
        data.doctorPhoneEncrypted = this.encryption.encrypt(phone, DOCTOR_PHONE_CONTEXT);
      }
    }
    const row = await this.prisma.healthProfile.upsert({
      where: { patientId },
      create: { patientId, ...data },
      update: data,
    });
    return this.toProfile(row);
  }

  // ── Personnes à prévenir ──────────────────────────────────────────────────

  async contacts(patientId: string): Promise<ContactView[]> {
    const rows = await this.prisma.emergencyContact.findMany({
      where: { patientId },
      orderBy: [{ createdAt: 'asc' }, { id: 'asc' }],
    });
    return rows.map((row) => this.toContact(row));
  }

  async addContact(patientId: string, dto: ContactDto): Promise<ContactView> {
    const phone = normalizePhone(dto.phone, this.config.countryCallingCode);
    if (!phone) throw this.invalidPhone();
    const row = await this.prisma.$transaction(async (tx) => {
      const count = await tx.emergencyContact.count({ where: { patientId } });
      if (count >= MAX_CONTACTS) {
        throw domainError(
          HttpStatus.UNPROCESSABLE_ENTITY,
          'contacts_limit',
          `Vous pouvez enregistrer ${MAX_CONTACTS} personnes au plus.`,
        );
      }
      return tx.emergencyContact.create({
        data: {
          patientId,
          name: dto.name.trim(),
          relation: dto.relation?.trim() || null,
          phoneEncrypted: this.encryption.encrypt(phone, CONTACT_PHONE_CONTEXT),
        },
      });
    });
    return this.toContact(row);
  }

  async removeContact(patientId: string, id: string): Promise<void> {
    const { count } = await this.prisma.emergencyContact.deleteMany({ where: { id, patientId } });
    if (count === 0) throw this.notFound();
  }

  // ── Carte d'urgence ───────────────────────────────────────────────────────

  async cardState(patientId: string): Promise<CardState> {
    const card = await this.prisma.emergencyCard.findUnique({ where: { patientId } });
    const [count, last] = await Promise.all([
      this.prisma.emergencyCardView.count({ where: { patientId } }),
      this.prisma.emergencyCardView.findFirst({
        where: { patientId },
        orderBy: { createdAt: 'desc' },
        select: { createdAt: true },
      }),
    ]);
    const now = new Date();
    return {
      active: !!card?.tokenHash && (!card.expiresAt || card.expiresAt > now),
      expiresAt: card?.expiresAt?.toISOString() ?? null,
      activatedAt: card?.activatedAt?.toISOString() ?? null,
      showAllergies: card?.showAllergies ?? true,
      showTreatments: card?.showTreatments ?? true,
      showContacts: card?.showContacts ?? true,
      views: { count, last: last?.createdAt.toISOString() ?? null },
    };
  }

  /**
   * Active la carte (ou en refait une : l'ancien QR code cesse de marcher). Le jeton n'est renvoyé qu'ici,
   * une seule fois ; seule son empreinte est conservée.
   */
  async activate(patientId: string, dto: ActivateCardDto, now = new Date()) {
    const token = randomToken(24);
    const expiresAt = dto.validForDays
      ? new Date(now.getTime() + dto.validForDays * 86_400_000)
      : null;
    const flags = {
      showAllergies: dto.showAllergies ?? true,
      showTreatments: dto.showTreatments ?? true,
      showContacts: dto.showContacts ?? true,
    };
    const data = {
      tokenHash: sha256Hex(token),
      expiresAt,
      activatedAt: now,
      revokedAt: null,
      ...flags,
    };
    await this.prisma.emergencyCard.upsert({
      where: { patientId },
      create: { patientId, ...data },
      update: data,
    });
    return { token, expiresAt: expiresAt?.toISOString() ?? null };
  }

  /** Change ce qui figure sur la carte, sans refaire le QR code. */
  async setOptions(patientId: string, dto: CardOptionsDto): Promise<CardState> {
    const card = await this.prisma.emergencyCard.findUnique({ where: { patientId } });
    if (!card?.tokenHash) {
      throw domainError(HttpStatus.CONFLICT, 'card_inactive', 'Activez d’abord votre carte.');
    }
    await this.prisma.emergencyCard.update({
      where: { patientId },
      data: {
        ...(dto.showAllergies !== undefined ? { showAllergies: dto.showAllergies } : {}),
        ...(dto.showTreatments !== undefined ? { showTreatments: dto.showTreatments } : {}),
        ...(dto.showContacts !== undefined ? { showContacts: dto.showContacts } : {}),
      },
    });
    return this.cardState(patientId);
  }

  async revoke(patientId: string, now = new Date()): Promise<void> {
    await this.prisma.emergencyCard.updateMany({
      where: { patientId },
      data: { tokenHash: null, expiresAt: null, revokedAt: now },
    });
  }

  /**
   * Lecture publique : celui qui scanne n'a pas de compte. Le jeton arrive dans le corps de la requête
   * (jamais dans l'adresse). Carte absente, révoquée ou expirée : la même réponse, on ne dit pas laquelle.
   */
  async lookup(token: string, ip: string, now = new Date()): Promise<PublicCard> {
    await this.limits.consume(`emergency:${ip}`, LOOKUPS_PER_MINUTE, 60, 'rate_limited');
    await this.limits.assertBelow(`emergency-fail:${ip}`, FAILED_LOOKUPS_PER_HOUR, 'rate_limited');
    const card = await this.prisma.emergencyCard.findUnique({
      where: { tokenHash: sha256Hex(token) },
    });
    if (!card || (card.expiresAt && card.expiresAt <= now)) {
      await this.limits.recordFailure(`emergency-fail:${ip}`, 3600);
      throw this.notFound();
    }
    const [names, profile] = await Promise.all([
      this.users.firstNames([card.patientId]),
      this.prisma.healthProfile.findUnique({ where: { patientId: card.patientId } }),
    ]);
    const treatments = card.showTreatments
      ? (await this.treatments.list(card.patientId, 'ACTIVE')).map((t) => ({
          name: t.name,
          dosageText: t.dosageText,
        }))
      : null;
    const contacts = card.showContacts ? await this.contacts(card.patientId) : null;
    await this.prisma.emergencyCardView.create({ data: { patientId: card.patientId } });
    return {
      firstName: names.get(card.patientId) ?? '',
      allergies: card.showAllergies ? (profile?.allergies ?? null) : null,
      treatments,
      contacts:
        contacts?.map((c) => ({ name: c.name, relation: c.relation, phone: c.phone })) ?? null,
    };
  }

  // ── Interne ───────────────────────────────────────────────────────────────

  private invalidPhone() {
    return domainError(
      HttpStatus.UNPROCESSABLE_ENTITY,
      'phone_invalid',
      'Ce numéro de téléphone n’est pas valide.',
    );
  }

  private notFound() {
    return domainError(HttpStatus.NOT_FOUND, 'not_found', 'Introuvable.');
  }

  private toProfile(
    row: {
      doctorName: string | null;
      doctorPhoneEncrypted: string | null;
      allergies: string | null;
    } | null,
  ): HealthProfileView {
    return {
      doctorName: row?.doctorName ?? null,
      doctorPhone: row?.doctorPhoneEncrypted
        ? this.encryption.decrypt(row.doctorPhoneEncrypted, DOCTOR_PHONE_CONTEXT)
        : null,
      allergies: row?.allergies ?? null,
    };
  }

  private toContact(row: {
    id: string;
    name: string;
    relation: string | null;
    phoneEncrypted: string;
  }): ContactView {
    return {
      id: row.id,
      name: row.name,
      relation: row.relation,
      phone: this.encryption.decrypt(row.phoneEncrypted, CONTACT_PHONE_CONTEXT),
    };
  }
}
