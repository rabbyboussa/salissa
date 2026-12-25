import { HttpStatus, Inject, Injectable } from '@nestjs/common';
import { domainError } from '../../common/http-errors';
import { PrismaService } from '../../infrastructure/prisma/prisma.service';
import {
  STORAGE_PROVIDER,
  type StorageProvider,
} from '../../infrastructure/providers/storage.provider';
import { CareService } from '../care/care.service';
import { NotificationsService } from '../notifications/notifications.service';
import { ExcludedMedicationsService } from '../pharmacies/excluded.service';
import { PharmaciesService } from '../pharmacies/pharmacies.service';
import { StockService } from '../pharmacies/stock.service';
import { UsersService } from '../users/users.service';
import type { OrderStatusName } from './domain/order-state';
import { isExcludedFromDelivery, MAX_TOTAL_XAF, quoteTotal } from './domain/quote';
import type { ListOrdersQuery, RefuseOrderDto, SendQuoteDto } from './dto/orders.dto';
import { OrderFlow } from './order-flow.service';
import { ORDER_UPDATED_TEXT } from './orders.service';
import {
  ORDER_INCLUDE,
  quoteView,
  type OrderRow,
  type QuoteView,
  type TimelineEntry,
} from './orders.views';

export interface PharmacistOrderSummary {
  id: string;
  reference: string;
  status: OrderStatusName;
  patientFirstName: string;
  imageCount: number;
  submittedAt: string | null;
  totalXaf: number | null;
}

export interface PharmacistOrderView extends PharmacistOrderSummary {
  /** Nom complet et note : visibles seulement une fois l'examen commencé. */
  patientName: string | null;
  note: string | null;
  images: Array<{ id: string; position: number }>;
  fulfillment: 'PICKUP' | 'DELIVERY' | null;
  refusalReason: string | null;
  quote: QuoteView | null;
  timeline: TimelineEntry[];
}

const SCOPES: Record<'todo' | 'waiting' | 'done', OrderStatusName[]> = {
  todo: ['SUBMITTED', 'IN_REVIEW'],
  waiting: ['QUOTE_SENT', 'AWAITING_PAYMENT'],
  done: [
    'PAID',
    'PREPARING',
    'READY',
    'OUT_FOR_DELIVERY',
    'DELIVERED',
    'PICKED_UP',
    'REFUSED',
    'EXPIRED',
    'CANCELLED',
    'DELIVERY_FAILED',
    'REFUNDED',
  ],
};
const IMAGE_URL_SECONDS = 60;
const REVIEWED: OrderStatusName[] = [
  'IN_REVIEW',
  'QUOTE_SENT',
  'AWAITING_PAYMENT',
  'PAID',
  'PREPARING',
  'READY',
  'OUT_FOR_DELIVERY',
  'DELIVERED',
  'PICKED_UP',
  'REFUSED',
  'EXPIRED',
  'CANCELLED',
  'DELIVERY_FAILED',
  'REFUNDED',
];

@Injectable()
export class PharmacistOrdersService {
  constructor(
    @Inject(PrismaService) private readonly prisma: PrismaService,
    @Inject(STORAGE_PROVIDER) private readonly storage: StorageProvider,
    @Inject(OrderFlow) private readonly flow: OrderFlow,
    @Inject(PharmaciesService) private readonly pharmacies: PharmaciesService,
    @Inject(StockService) private readonly stock: StockService,
    @Inject(ExcludedMedicationsService) private readonly excluded: ExcludedMedicationsService,
    @Inject(UsersService) private readonly users: UsersService,
    @Inject(CareService) private readonly care: CareService,
    @Inject(NotificationsService) private readonly notifications: NotificationsService,
  ) {}

  async queue(
    userId: string,
    query: ListOrdersQuery,
  ): Promise<{ items: PharmacistOrderSummary[]; nextCursor: string | null }> {
    const pharmacy = await this.pharmacies.activeFor(userId);
    const limit = query.limit ?? 20;
    const scope = query.scope ?? 'todo';
    const rows = await this.prisma.order.findMany({
      where: { pharmacyId: pharmacy.id, status: { in: SCOPES[scope] } },
      include: ORDER_INCLUDE,
      orderBy:
        scope === 'todo'
          ? [{ submittedAt: 'asc' }, { id: 'asc' }]
          : [{ updatedAt: 'desc' }, { id: 'desc' }],
      take: limit + 1,
      ...(query.cursor ? { cursor: { id: query.cursor }, skip: 1 } : {}),
    });
    const page = rows.slice(0, limit);
    const names = await this.users.firstNames(page.map((r) => r.patientId));
    return {
      items: page.map((row) => this.summary(row, names.get(row.patientId) ?? '')),
      nextCursor: rows.length > limit ? (page[page.length - 1]?.id ?? null) : null,
    };
  }

  async get(userId: string, id: string): Promise<PharmacistOrderView> {
    const pharmacy = await this.pharmacies.activeFor(userId);
    const row = await this.inPharmacy(pharmacy.id, id);
    const reviewed = REVIEWED.includes(row.status);
    const names = await this.users.firstNames([row.patientId]);
    // Tant que l'examen n'a pas commencé : prénom seulement, ni nom ni note.
    const patientName = reviewed ? await this.users.fullName(row.patientId) : null;
    if (reviewed) await this.care.logAccess(row.patientId, userId, 'ORDER_VIEWED');
    const quote = row.quotes[0];
    return {
      ...this.summary(row, names.get(row.patientId) ?? ''),
      patientName,
      note: reviewed ? row.patientNote : null,
      images: row.images.map((i) => ({ id: i.id, position: i.position })),
      fulfillment: row.fulfillment,
      refusalReason: row.refusalReason,
      quote: quote ? quoteView(quote) : null,
      timeline: row.events.map((e) => ({ status: e.toStatus, at: e.createdAt.toISOString() })),
    };
  }

  /** Prend la commande en charge : les photos de l'ordonnance ne s'ouvrent qu'à partir d'ici. */
  async startReview(userId: string, id: string): Promise<PharmacistOrderView> {
    const pharmacy = await this.pharmacies.activeFor(userId);
    await this.inPharmacy(pharmacy.id, id);
    await this.prisma.$transaction(async (tx) => {
      const locked = await this.flow.lock(tx, id);
      if (!locked || locked.pharmacyId !== pharmacy.id) throw this.notFound();
      await this.flow.move(
        tx,
        locked,
        'IN_REVIEW',
        { kind: 'PHARMACIST', id: userId },
        {
          reviewedById: userId,
        },
      );
    });
    return this.get(userId, id);
  }

  async imageUrl(
    userId: string,
    id: string,
    imageId: string,
  ): Promise<{ url: string; expiresInSeconds: number }> {
    const pharmacy = await this.pharmacies.activeFor(userId);
    const row = await this.inPharmacy(pharmacy.id, id);
    if (!REVIEWED.includes(row.status)) {
      throw domainError(
        HttpStatus.CONFLICT,
        'review_not_started',
        'Commencez l’examen pour ouvrir l’ordonnance.',
      );
    }
    const image = row.images.find((i) => i.id === imageId);
    if (!image) throw domainError(HttpStatus.NOT_FOUND, 'not_found', 'Photo introuvable.');
    // Journal d'audit en ajout seul : chaque ouverture d'une ordonnance par un tiers est tracée.
    await this.care.logAccess(row.patientId, userId, 'PRESCRIPTION_VIEWED');
    return {
      url: await this.storage.getSignedUrl(image.storageKey, IMAGE_URL_SECONDS),
      expiresInSeconds: IMAGE_URL_SECONDS,
    };
  }

  /**
   * Envoie un devis. Les prix viennent du stock de la pharmacie (jamais du client), le total est calculé ici,
   * et les quantités sont mises de côté sous verrou tant que le devis est valable.
   */
  async sendQuote(userId: string, id: string, dto: SendQuoteDto): Promise<PharmacistOrderView> {
    const pharmacy = await this.pharmacies.activeFor(userId);
    await this.inPharmacy(pharmacy.id, id);
    for (const line of dto.lines) {
      if (line.kind === 'EQUIVALENT' && !line.substituteFor?.trim()) {
        throw domainError(
          HttpStatus.UNPROCESSABLE_ENTITY,
          'substitute_required',
          'Pour un équivalent, écrivez le médicament de l’ordonnance qu’il remplace.',
        );
      }
    }
    const excludedKeys = await this.excluded.activeKeys();
    const patientId = await this.prisma.$transaction(async (tx) => {
      const locked = await this.flow.lock(tx, id);
      if (!locked || locked.pharmacyId !== pharmacy.id) throw this.notFound();
      if (locked.status !== 'IN_REVIEW') {
        throw domainError(
          HttpStatus.CONFLICT,
          'order_transition_invalid',
          'Commencez l’examen avant d’envoyer un devis.',
        );
      }
      const info = await this.stock.reserve(
        tx,
        pharmacy.id,
        dto.lines.map((l) => ({ stockItemId: l.stockItemId, quantity: l.quantity })),
        id,
        userId,
      );
      const lines = dto.lines.map((line, position) => {
        const item = info.get(line.stockItemId);
        if (!item) throw this.notFound();
        return {
          stockItemId: line.stockItemId,
          kind: line.kind,
          label: item.name,
          substituteFor: line.kind === 'EQUIVALENT' ? (line.substituteFor?.trim() ?? null) : null,
          quantity: line.quantity,
          unitPriceXaf: item.unitPriceXaf,
          lineTotalXaf: line.quantity * item.unitPriceXaf,
          position,
        };
      });
      const total = quoteTotal(lines);
      if (total > MAX_TOTAL_XAF) {
        throw domainError(
          HttpStatus.UNPROCESSABLE_ENTITY,
          'quote_too_large',
          'Ce devis est trop élevé.',
        );
      }
      const version = (await tx.quote.count({ where: { orderId: id } })) + 1;
      await tx.quote.create({
        data: {
          orderId: id,
          version,
          totalXaf: total,
          deliveryAllowed: !lines.some((l) => isExcludedFromDelivery(l.label, excludedKeys)),
          note: dto.note?.trim() || null,
          createdById: userId,
          expiresAt: new Date(Date.now() + pharmacy.quoteValidityHours * 3_600_000),
          lines: { create: lines },
        },
      });
      await this.flow.move(
        tx,
        locked,
        'QUOTE_SENT',
        { kind: 'PHARMACIST', id: userId },
        {
          prescriptionValidatedAt: new Date(),
          reviewedById: userId,
        },
      );
      return locked.patientId;
    });
    await this.notifications
      .notifyNeutral(patientId, { push: ORDER_UPDATED_TEXT })
      .catch(() => undefined);
    return this.get(userId, id);
  }

  async refuse(userId: string, id: string, dto: RefuseOrderDto): Promise<PharmacistOrderView> {
    const pharmacy = await this.pharmacies.activeFor(userId);
    await this.inPharmacy(pharmacy.id, id);
    const patientId = await this.prisma.$transaction(async (tx) => {
      const locked = await this.flow.lock(tx, id);
      if (!locked || locked.pharmacyId !== pharmacy.id) throw this.notFound();
      await this.flow.move(
        tx,
        locked,
        'REFUSED',
        { kind: 'PHARMACIST', id: userId },
        {
          refusalReason: dto.reason.trim(),
          reviewedById: userId,
        },
      );
      return locked.patientId;
    });
    await this.notifications
      .notifyNeutral(patientId, { push: ORDER_UPDATED_TEXT })
      .catch(() => undefined);
    return this.get(userId, id);
  }

  private summary(row: OrderRow, patientFirstName: string): PharmacistOrderSummary {
    return {
      id: row.id,
      reference: row.reference,
      status: row.status,
      patientFirstName,
      imageCount: row.images.length,
      submittedAt: row.submittedAt?.toISOString() ?? null,
      totalXaf: row.quotes[0]?.totalXaf ?? null,
    };
  }

  private async inPharmacy(pharmacyId: string, id: string): Promise<OrderRow> {
    // Un brouillon n'existe pas encore pour la pharmacie.
    const row = await this.prisma.order.findFirst({
      where: { id, pharmacyId, status: { not: 'DRAFT' } },
      include: ORDER_INCLUDE,
    });
    if (!row) throw this.notFound();
    return row;
  }

  private notFound() {
    return domainError(HttpStatus.NOT_FOUND, 'not_found', 'Commande introuvable.');
  }
}
