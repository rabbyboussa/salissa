import { HttpStatus, Inject, Injectable } from '@nestjs/common';
import { domainError } from '../../common/http-errors';
import { normalizePhone } from '../../common/phone';
import { APP_CONFIG, type AppConfig } from '../../config/config.module';
import type { Prisma } from '../../generated/prisma/client';
import { PrismaService } from '../../infrastructure/prisma/prisma.service';
import { UsersService } from '../users/users.service';
import type {
  CreatePharmacyDto,
  DutyDto,
  HoursItemDto,
  PharmacySettingsDto,
} from './dto/pharmacies.dto';
import { isOnDuty, isOpenAt } from './domain/schedule';

export interface PharmacyView {
  id: string;
  name: string;
  city: string;
  district: string;
  landmark: string | null;
  phone: string;
  status: 'PENDING' | 'APPROVED' | 'SUSPENDED';
  quoteValidityHours: number;
  hours: Array<{ weekday: number; opensMin: number; closesMin: number }>;
  duties: Array<{ id: string; fromDate: string; toDate: string }>;
  openNow: boolean;
  onDuty: boolean;
}

type Row = Prisma.PharmacyGetPayload<{ include: { hours: true; duties: true } }>;

const day = (date: Date): string => date.toISOString().slice(0, 10);

@Injectable()
export class PharmaciesService {
  constructor(
    @Inject(PrismaService) private readonly prisma: PrismaService,
    @Inject(UsersService) private readonly users: UsersService,
    @Inject(APP_CONFIG) private readonly config: AppConfig,
  ) {}

  private view(row: Row, now = new Date()): PharmacyView {
    const hours = row.hours
      .map((h) => ({ weekday: h.weekday, opensMin: h.opensMin, closesMin: h.closesMin }))
      .sort((a, b) => a.weekday - b.weekday);
    const duties = row.duties
      .map((d) => ({ id: d.id, fromDate: day(d.fromDate), toDate: day(d.toDate) }))
      .sort((a, b) => a.fromDate.localeCompare(b.fromDate));
    return {
      id: row.id,
      name: row.name,
      city: row.city,
      district: row.district,
      landmark: row.landmark,
      phone: row.phone,
      status: row.status,
      quoteValidityHours: row.quoteValidityHours,
      hours,
      duties,
      openNow: isOpenAt(hours, now, row.timezone),
      onDuty: isOnDuty(duties, now, row.timezone),
    };
  }

  // ── Annuaire (patient) ───────────────────────────────────────────────────

  async directory(q?: string): Promise<{ items: PharmacyView[] }> {
    const text = q?.trim();
    const rows = await this.prisma.pharmacy.findMany({
      where: {
        status: 'APPROVED',
        ...(text
          ? {
              OR: [
                { name: { contains: text, mode: 'insensitive' } },
                { city: { contains: text, mode: 'insensitive' } },
                { district: { contains: text, mode: 'insensitive' } },
              ],
            }
          : {}),
      },
      include: { hours: true, duties: true },
      orderBy: [{ city: 'asc' }, { name: 'asc' }],
      take: 100,
    });
    const now = new Date();
    const items = rows.map((row) => this.view(row, now));
    // Les pharmacies de garde ou ouvertes d'abord : c'est ce que cherche quelqu'un qui a besoin de ses médicaments.
    items.sort(
      (a, b) =>
        Number(b.openNow || b.onDuty) - Number(a.openNow || a.onDuty) ||
        a.city.localeCompare(b.city) ||
        a.name.localeCompare(b.name),
    );
    return { items };
  }

  async approvedOrThrow(pharmacyId: string): Promise<PharmacyView> {
    const row = await this.prisma.pharmacy.findFirst({
      where: { id: pharmacyId, status: 'APPROVED' },
      include: { hours: true, duties: true },
    });
    if (!row) {
      throw domainError(HttpStatus.NOT_FOUND, 'pharmacy_not_found', 'Pharmacie introuvable.');
    }
    return this.view(row);
  }

  async names(pharmacyIds: string[]): Promise<Map<string, PharmacyView>> {
    const rows = await this.prisma.pharmacy.findMany({
      where: { id: { in: pharmacyIds } },
      include: { hours: true, duties: true },
    });
    return new Map(rows.map((row) => [row.id, this.view(row)]));
  }

  // ── Espace pharmacien ────────────────────────────────────────────────────

  /** La pharmacie du pharmacien connecté, quel que soit son statut (il peut préparer son stock avant validation). */
  async mine(userId: string): Promise<PharmacyView> {
    const member = await this.prisma.pharmacyMember.findUnique({
      where: { userId },
      include: { pharmacy: { include: { hours: true, duties: true } } },
    });
    if (!member) {
      throw domainError(
        HttpStatus.FORBIDDEN,
        'pharmacy_membership_required',
        'Votre compte n’est rattaché à aucune pharmacie.',
      );
    }
    return this.view(member.pharmacy);
  }

  /** Pharmacie qui peut recevoir et traiter des commandes : validée par l'administrateur. */
  async activeFor(userId: string): Promise<PharmacyView> {
    const pharmacy = await this.mine(userId);
    if (pharmacy.status !== 'APPROVED') {
      throw domainError(
        HttpStatus.FORBIDDEN,
        'pharmacy_not_approved',
        'Votre pharmacie n’est pas encore validée.',
      );
    }
    return pharmacy;
  }

  async memberIds(pharmacyId: string): Promise<string[]> {
    const rows = await this.prisma.pharmacyMember.findMany({
      where: { pharmacyId },
      select: { userId: true },
    });
    return rows.map((row) => row.userId);
  }

  async updateSettings(userId: string, dto: PharmacySettingsDto): Promise<PharmacyView> {
    const mine = await this.mine(userId);
    const data: Prisma.PharmacyUpdateInput = {};
    if (dto.name !== undefined) data.name = dto.name.trim();
    if (dto.city !== undefined) data.city = dto.city.trim();
    if (dto.district !== undefined) data.district = dto.district.trim();
    if (dto.landmark !== undefined) data.landmark = dto.landmark.trim() || null;
    if (dto.phone !== undefined) data.phone = dto.phone.trim();
    if (dto.quoteValidityHours !== undefined) data.quoteValidityHours = dto.quoteValidityHours;
    await this.prisma.pharmacy.update({ where: { id: mine.id }, data });
    return this.mine(userId);
  }

  async setHours(userId: string, hours: HoursItemDto[]): Promise<PharmacyView> {
    const mine = await this.mine(userId);
    const days = new Set(hours.map((h) => h.weekday));
    if (days.size !== hours.length || hours.some((h) => h.opensMin >= h.closesMin)) {
      throw domainError(
        HttpStatus.UNPROCESSABLE_ENTITY,
        'hours_invalid',
        'Un seul créneau par jour, et l’ouverture doit précéder la fermeture.',
      );
    }
    await this.prisma.$transaction([
      this.prisma.pharmacyHours.deleteMany({ where: { pharmacyId: mine.id } }),
      this.prisma.pharmacyHours.createMany({
        data: hours.map((h) => ({ ...h, pharmacyId: mine.id })),
      }),
    ]);
    return this.mine(userId);
  }

  async addDuty(userId: string, dto: DutyDto): Promise<PharmacyView> {
    const mine = await this.mine(userId);
    if (dto.fromDate > dto.toDate) {
      throw domainError(
        HttpStatus.UNPROCESSABLE_ENTITY,
        'duty_invalid',
        'La fin de la garde doit suivre son début.',
      );
    }
    await this.prisma.pharmacyDuty.create({
      data: {
        pharmacyId: mine.id,
        fromDate: new Date(`${dto.fromDate.slice(0, 10)}T00:00:00Z`),
        toDate: new Date(`${dto.toDate.slice(0, 10)}T00:00:00Z`),
      },
    });
    return this.mine(userId);
  }

  async removeDuty(userId: string, dutyId: string): Promise<PharmacyView> {
    const mine = await this.mine(userId);
    await this.prisma.pharmacyDuty.deleteMany({ where: { id: dutyId, pharmacyId: mine.id } });
    return this.mine(userId);
  }

  // ── Administration ───────────────────────────────────────────────────────

  async adminList(): Promise<{ items: Array<PharmacyView & { members: number }> }> {
    const rows = await this.prisma.pharmacy.findMany({
      include: { hours: true, duties: true, _count: { select: { members: true } } },
      orderBy: [{ status: 'asc' }, { createdAt: 'desc' }],
      take: 200,
    });
    return { items: rows.map((row) => ({ ...this.view(row), members: row._count.members })) };
  }

  async adminCreate(dto: CreatePharmacyDto): Promise<PharmacyView> {
    const row = await this.prisma.pharmacy.create({
      data: {
        name: dto.name.trim(),
        city: dto.city.trim(),
        district: dto.district.trim(),
        landmark: dto.landmark?.trim() || null,
        phone: dto.phone.trim(),
      },
      include: { hours: true, duties: true },
    });
    return this.view(row);
  }

  async adminSetStatus(id: string, status: 'APPROVED' | 'SUSPENDED'): Promise<PharmacyView> {
    const found = await this.prisma.pharmacy.findUnique({ where: { id } });
    if (!found) {
      throw domainError(HttpStatus.NOT_FOUND, 'pharmacy_not_found', 'Pharmacie introuvable.');
    }
    const row = await this.prisma.pharmacy.update({
      where: { id },
      data: { status },
      include: { hours: true, duties: true },
    });
    return this.view(row);
  }

  /** Rattache un compte pharmacien (désigné par son numéro) à une pharmacie. */
  async adminAddMember(pharmacyId: string, phoneInput: string): Promise<void> {
    const pharmacy = await this.prisma.pharmacy.findUnique({ where: { id: pharmacyId } });
    if (!pharmacy) {
      throw domainError(HttpStatus.NOT_FOUND, 'pharmacy_not_found', 'Pharmacie introuvable.');
    }
    const phone = normalizePhone(phoneInput, this.config.countryCallingCode);
    const user = phone ? await this.users.findByPhone(phone) : null;
    if (!user || user.status !== 'ACTIVE' || !this.users.hasRole(user, 'PHARMACIST')) {
      throw domainError(
        HttpStatus.UNPROCESSABLE_ENTITY,
        'pharmacist_not_found',
        'Aucun compte pharmacien actif avec ce numéro.',
      );
    }
    const existing = await this.prisma.pharmacyMember.findUnique({ where: { userId: user.id } });
    if (existing && existing.pharmacyId !== pharmacyId) {
      throw domainError(
        HttpStatus.CONFLICT,
        'pharmacist_already_assigned',
        'Ce pharmacien est déjà rattaché à une autre pharmacie.',
      );
    }
    if (!existing)
      await this.prisma.pharmacyMember.create({ data: { pharmacyId, userId: user.id } });
  }

  async adminRemoveMember(pharmacyId: string, userId: string): Promise<void> {
    await this.prisma.pharmacyMember.deleteMany({ where: { pharmacyId, userId } });
  }
}
