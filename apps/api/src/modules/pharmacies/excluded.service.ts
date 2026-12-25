import { HttpStatus, Inject, Injectable } from '@nestjs/common';
import { domainError } from '../../common/http-errors';
import { PrismaService } from '../../infrastructure/prisma/prisma.service';
import { nameKey } from '../orders/domain/quote';

export interface ExcludedView {
  id: string;
  name: string;
  active: boolean;
}

@Injectable()
export class ExcludedMedicationsService {
  constructor(@Inject(PrismaService) private readonly prisma: PrismaService) {}

  async list(): Promise<{ items: ExcludedView[] }> {
    const rows = await this.prisma.excludedMedication.findMany({
      orderBy: { name: 'asc' },
      take: 500,
    });
    return { items: rows.map((r) => ({ id: r.id, name: r.name, active: r.active })) };
  }

  async add(name: string): Promise<ExcludedView> {
    const key = nameKey(name);
    if (key.length < 2) {
      throw domainError(
        HttpStatus.UNPROCESSABLE_ENTITY,
        'name_invalid',
        'Écrivez un nom de médicament.',
      );
    }
    const row = await this.prisma.excludedMedication.upsert({
      where: { nameKey: key },
      create: { name: name.trim(), nameKey: key },
      update: { active: true },
    });
    return { id: row.id, name: row.name, active: row.active };
  }

  async setActive(id: string, active: boolean): Promise<ExcludedView> {
    const found = await this.prisma.excludedMedication.findUnique({ where: { id } });
    if (!found) throw domainError(HttpStatus.NOT_FOUND, 'not_found', 'Introuvable.');
    const row = await this.prisma.excludedMedication.update({ where: { id }, data: { active } });
    return { id: row.id, name: row.name, active: row.active };
  }

  /** Noms normalisés des médicaments que l'on ne livre pas. */
  async activeKeys(): Promise<string[]> {
    const rows = await this.prisma.excludedMedication.findMany({
      where: { active: true },
      select: { nameKey: true },
    });
    return rows.map((r) => r.nameKey);
  }
}
