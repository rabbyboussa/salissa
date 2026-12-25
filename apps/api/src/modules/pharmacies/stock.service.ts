import { HttpStatus, Inject, Injectable } from '@nestjs/common';
import { domainError } from '../../common/http-errors';
import type { Prisma } from '../../generated/prisma/client';
import { PrismaService } from '../../infrastructure/prisma/prisma.service';
import { nameKey } from '../orders/domain/quote';
import { PharmaciesService } from './pharmacies.service';
import type { AdjustStockDto, CreateStockItemDto, UpdateStockItemDto } from './dto/pharmacies.dto';

export interface StockItemView {
  id: string;
  name: string;
  unitPriceXaf: number;
  onHand: number;
  reserved: number;
  available: number;
  active: boolean;
}

type Tx = Prisma.TransactionClient;
type Row = {
  id: string;
  name: string;
  unitPriceXaf: number;
  onHand: number;
  reserved: number;
  active: boolean;
};

const view = (row: Row): StockItemView => ({
  id: row.id,
  name: row.name,
  unitPriceXaf: row.unitPriceXaf,
  onHand: row.onHand,
  reserved: row.reserved,
  available: row.onHand - row.reserved,
  active: row.active,
});

const isUnique = (error: unknown): boolean => (error as { code?: string }).code === 'P2002';

export interface StockDemand {
  stockItemId: string;
  quantity: number;
}

@Injectable()
export class StockService {
  constructor(
    @Inject(PrismaService) private readonly prisma: PrismaService,
    @Inject(PharmaciesService) private readonly pharmacies: PharmaciesService,
  ) {}

  async list(userId: string): Promise<{ items: StockItemView[] }> {
    const pharmacy = await this.pharmacies.mine(userId);
    const rows = await this.prisma.stockItem.findMany({
      where: { pharmacyId: pharmacy.id },
      orderBy: { name: 'asc' },
      take: 500,
    });
    return { items: rows.map(view) };
  }

  async create(userId: string, dto: CreateStockItemDto): Promise<StockItemView> {
    const pharmacy = await this.pharmacies.mine(userId);
    try {
      return await this.prisma.$transaction(async (tx) => {
        const row = await tx.stockItem.create({
          data: {
            pharmacyId: pharmacy.id,
            name: dto.name.trim(),
            nameKey: nameKey(dto.name),
            unitPriceXaf: dto.unitPriceXaf,
            onHand: dto.quantity,
          },
        });
        if (dto.quantity > 0) {
          await tx.stockMovement.create({
            data: { stockItemId: row.id, kind: 'RESTOCK', delta: dto.quantity, actorId: userId },
          });
        }
        return view(row);
      });
    } catch (error) {
      if (isUnique(error)) throw this.duplicate();
      throw error;
    }
  }

  async update(userId: string, id: string, dto: UpdateStockItemDto): Promise<StockItemView> {
    const pharmacy = await this.pharmacies.mine(userId);
    await this.owned(pharmacy.id, id);
    try {
      const row = await this.prisma.stockItem.update({
        where: { id },
        data: {
          ...(dto.name !== undefined ? { name: dto.name.trim(), nameKey: nameKey(dto.name) } : {}),
          ...(dto.unitPriceXaf !== undefined ? { unitPriceXaf: dto.unitPriceXaf } : {}),
          ...(dto.active !== undefined ? { active: dto.active } : {}),
        },
      });
      return view(row);
    } catch (error) {
      if (isUnique(error)) throw this.duplicate();
      throw error;
    }
  }

  /** Entrée ou correction de stock, sous verrou : on ne descend jamais sous ce qui est déjà promis. */
  async adjust(userId: string, id: string, dto: AdjustStockDto): Promise<StockItemView> {
    if (dto.delta === 0) {
      throw domainError(
        HttpStatus.UNPROCESSABLE_ENTITY,
        'stock_delta_invalid',
        'Écrivez une quantité.',
      );
    }
    const pharmacy = await this.pharmacies.mine(userId);
    await this.owned(pharmacy.id, id);
    return this.prisma.$transaction(async (tx) => {
      const [locked] = await tx.$queryRaw<Array<{ on_hand: number; reserved: number }>>`
        SELECT on_hand, reserved FROM stock_items WHERE id = ${id}::uuid FOR UPDATE`;
      if (!locked) throw this.notFound();
      const next = locked.on_hand + dto.delta;
      if (next < locked.reserved || next < 0 || next > 1_000_000) {
        throw domainError(
          HttpStatus.UNPROCESSABLE_ENTITY,
          'stock_below_reserved',
          'Cette quantité est inférieure à ce qui est déjà promis dans des devis en cours.',
        );
      }
      const row = await tx.stockItem.update({ where: { id }, data: { onHand: next } });
      await tx.stockMovement.create({
        data: { stockItemId: id, kind: dto.kind, delta: dto.delta, actorId: userId },
      });
      return view(row);
    });
  }

  /**
   * Met de côté les quantités d'un devis. Les lignes sont verrouillées dans l'ordre des identifiants (pas
   * d'interblocage entre deux devis) et l'opération échoue si une seule n'a pas assez de stock disponible.
   */
  async reserve(
    tx: Tx,
    pharmacyId: string,
    demands: StockDemand[],
    orderId: string,
    actorId: string,
  ): Promise<Map<string, { name: string; unitPriceXaf: number }>> {
    const merged = new Map<string, number>();
    for (const d of demands)
      merged.set(d.stockItemId, (merged.get(d.stockItemId) ?? 0) + d.quantity);
    const ids = [...merged.keys()].sort();
    const rows = await tx.$queryRaw<
      Array<{
        id: string;
        name: string;
        unit_price_xaf: number;
        on_hand: number;
        reserved: number;
        active: boolean;
        pharmacy_id: string;
      }>
    >`SELECT id, name, unit_price_xaf, on_hand, reserved, active, pharmacy_id
      FROM stock_items WHERE id = ANY(${ids}::uuid[]) ORDER BY id FOR UPDATE`;
    if (rows.length !== ids.length || rows.some((r) => r.pharmacy_id !== pharmacyId || !r.active)) {
      throw domainError(
        HttpStatus.UNPROCESSABLE_ENTITY,
        'stock_item_unknown',
        'Un des médicaments n’est pas dans votre stock.',
      );
    }
    const info = new Map<string, { name: string; unitPriceXaf: number }>();
    for (const row of rows) {
      const wanted = merged.get(row.id) ?? 0;
      if (row.on_hand - row.reserved < wanted) {
        throw domainError(
          HttpStatus.CONFLICT,
          'stock_insufficient',
          `Stock insuffisant pour ${row.name}.`,
        );
      }
      await tx.stockItem.update({
        where: { id: row.id },
        data: { reserved: row.reserved + wanted },
      });
      await tx.stockMovement.create({
        data: { stockItemId: row.id, kind: 'RESERVE', delta: wanted, orderId, actorId },
      });
      info.set(row.id, { name: row.name, unitPriceXaf: row.unit_price_xaf });
    }
    return info;
  }

  /** Libère ce qu'un devis avait mis de côté (refus, expiration, annulation). */
  async release(
    tx: Tx,
    demands: StockDemand[],
    orderId: string,
    actorId: string | null,
  ): Promise<void> {
    const merged = new Map<string, number>();
    for (const d of demands)
      merged.set(d.stockItemId, (merged.get(d.stockItemId) ?? 0) + d.quantity);
    const ids = [...merged.keys()].sort();
    if (ids.length === 0) return;
    const rows = await tx.$queryRaw<Array<{ id: string; reserved: number }>>`
      SELECT id, reserved FROM stock_items WHERE id = ANY(${ids}::uuid[]) ORDER BY id FOR UPDATE`;
    for (const row of rows) {
      const back = Math.min(merged.get(row.id) ?? 0, row.reserved);
      if (back <= 0) continue;
      await tx.stockItem.update({ where: { id: row.id }, data: { reserved: row.reserved - back } });
      await tx.stockMovement.create({
        data: { stockItemId: row.id, kind: 'RELEASE', delta: back, orderId, actorId },
      });
    }
  }

  private async owned(pharmacyId: string, id: string): Promise<void> {
    const found = await this.prisma.stockItem.findFirst({
      where: { id, pharmacyId },
      select: { id: true },
    });
    if (!found) throw this.notFound();
  }

  private notFound() {
    return domainError(
      HttpStatus.NOT_FOUND,
      'not_found',
      'Médicament introuvable dans votre stock.',
    );
  }

  private duplicate() {
    return domainError(
      HttpStatus.CONFLICT,
      'stock_item_exists',
      'Un médicament de même nom existe déjà dans votre stock.',
    );
  }
}
