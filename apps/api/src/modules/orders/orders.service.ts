import { randomInt, randomUUID } from 'node:crypto';
import { HttpStatus, Inject, Injectable, Logger } from '@nestjs/common';
import { domainError } from '../../common/http-errors';
import { PrismaService } from '../../infrastructure/prisma/prisma.service';
import {
  STORAGE_PROVIDER,
  type StorageProvider,
} from '../../infrastructure/providers/storage.provider';
import { NotificationsService } from '../notifications/notifications.service';
import { PharmaciesService } from '../pharmacies/pharmacies.service';
import { StockService } from '../pharmacies/stock.service';
import { ImageService } from '../treatments/image.service';
import {
  CANCELLABLE_BY_PATIENT,
  isTerminal,
  TERMINAL_STATUSES,
  type OrderStatusName,
} from './domain/order-state';
import { equivalentConsentMissing, makeReference } from './domain/quote';
import type {
  AcceptQuoteDto,
  CreateOrderDto,
  DeclineQuoteDto,
  ListOrdersQuery,
  UpdateOrderDto,
} from './dto/orders.dto';
import { OrderFlow } from './order-flow.service';
import { ORDER_INCLUDE, orderView, type OrderRow, type OrderView } from './orders.views';

/** Textes de notification : neutres, jamais de médicament, de maladie ni de montant. */
export const ORDER_UPDATED_TEXT = 'Votre commande Salissa a une mise à jour. Ouvrez l’application.';
export const ORDER_TO_REVIEW_TEXT = 'Une commande Salissa est à examiner. Ouvrez l’application.';
export const ORDER_CHANGED_TEXT = 'Une commande Salissa a changé. Ouvrez l’application.';

const MAX_IMAGES = 4;
const MAX_OPEN_ORDERS = 5;
const IMAGE_URL_SECONDS = 60;
const isUnique = (error: unknown): boolean => (error as { code?: string }).code === 'P2002';

@Injectable()
export class OrdersService {
  private readonly logger = new Logger(OrdersService.name);

  constructor(
    @Inject(PrismaService) private readonly prisma: PrismaService,
    @Inject(STORAGE_PROVIDER) private readonly storage: StorageProvider,
    @Inject(ImageService) private readonly images: ImageService,
    @Inject(OrderFlow) private readonly flow: OrderFlow,
    @Inject(PharmaciesService) private readonly pharmacies: PharmaciesService,
    @Inject(StockService) private readonly stock: StockService,
    @Inject(NotificationsService) private readonly notifications: NotificationsService,
  ) {}

  // ── Lecture ────────────────────────────────────────────────────────────────

  async list(
    patientId: string,
    query: ListOrdersQuery,
  ): Promise<{ items: OrderView[]; nextCursor: string | null }> {
    const limit = query.limit ?? 20;
    const rows = await this.prisma.order.findMany({
      where: { patientId },
      include: ORDER_INCLUDE,
      orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
      take: limit + 1,
      ...(query.cursor ? { cursor: { id: query.cursor }, skip: 1 } : {}),
    });
    const page = rows.slice(0, limit);
    return {
      items: await this.views(page),
      nextCursor: rows.length > limit ? (page[page.length - 1]?.id ?? null) : null,
    };
  }

  async get(patientId: string, id: string): Promise<OrderView> {
    const row = await this.owned(patientId, id);
    return (await this.views([row]))[0] as OrderView;
  }

  // ── Brouillon ──────────────────────────────────────────────────────────────

  async create(patientId: string, dto: CreateOrderDto): Promise<OrderView> {
    await this.pharmacies.approvedOrThrow(dto.pharmacyId);
    const open = await this.prisma.order.count({
      where: { patientId, status: { notIn: [...TERMINAL_STATUSES] } },
    });
    if (open >= MAX_OPEN_ORDERS) {
      throw domainError(
        HttpStatus.CONFLICT,
        'too_many_open_orders',
        'Vous avez déjà plusieurs commandes en cours. Terminez-en une d’abord.',
      );
    }
    const row = await this.createRow(patientId, dto.pharmacyId, dto.note?.trim() || null, null);
    return (await this.views([row]))[0] as OrderView;
  }

  /** Nouvelle commande à partir d'une précédente : même pharmacie, nouvelle ordonnance à joindre. */
  async renew(patientId: string, id: string): Promise<OrderView> {
    const source = await this.owned(patientId, id);
    if (source.status === 'DRAFT') {
      throw domainError(
        HttpStatus.CONFLICT,
        'order_transition_invalid',
        'Cette commande n’a pas encore été envoyée.',
      );
    }
    await this.pharmacies.approvedOrThrow(source.pharmacyId);
    const open = await this.prisma.order.count({
      where: { patientId, status: { notIn: [...TERMINAL_STATUSES] } },
    });
    if (open >= MAX_OPEN_ORDERS) {
      throw domainError(
        HttpStatus.CONFLICT,
        'too_many_open_orders',
        'Vous avez déjà plusieurs commandes en cours. Terminez-en une d’abord.',
      );
    }
    const row = await this.createRow(patientId, source.pharmacyId, source.patientNote, source.id);
    return (await this.views([row]))[0] as OrderView;
  }

  async update(patientId: string, id: string, dto: UpdateOrderDto): Promise<OrderView> {
    const order = await this.owned(patientId, id);
    this.requireStatus(order, ['DRAFT']);
    if (dto.pharmacyId) await this.pharmacies.approvedOrThrow(dto.pharmacyId);
    await this.prisma.order.update({
      where: { id },
      data: {
        ...(dto.pharmacyId ? { pharmacyId: dto.pharmacyId } : {}),
        ...(dto.note !== undefined ? { patientNote: dto.note.trim() || null } : {}),
      },
    });
    return this.get(patientId, id);
  }

  async addImage(patientId: string, id: string, raw: Buffer): Promise<OrderView> {
    const order = await this.owned(patientId, id);
    this.requireStatus(order, ['DRAFT']);
    if (order.images.length >= MAX_IMAGES) {
      throw domainError(
        HttpStatus.CONFLICT,
        'order_images_limit',
        'Vous pouvez joindre 4 photos au plus.',
      );
    }
    const { body, contentType } = await this.images.sanitize(raw);
    const taken = new Set(order.images.map((i) => i.position));
    const position = [0, 1, 2, 3].find((p) => !taken.has(p)) ?? 0;
    const key = `orders/${patientId}/${id}/${randomUUID()}.webp`;
    await this.storage.put({ key, body, contentType });
    try {
      await this.prisma.orderImage.create({
        data: { orderId: id, position, storageKey: key, sizeBytes: body.length },
      });
    } catch (error) {
      await this.storage.delete(key).catch(() => undefined);
      if (isUnique(error)) {
        throw domainError(HttpStatus.CONFLICT, 'order_images_limit', 'Réessayez dans un instant.');
      }
      throw error;
    }
    return this.get(patientId, id);
  }

  async removeImage(patientId: string, id: string, imageId: string): Promise<OrderView> {
    const order = await this.owned(patientId, id);
    this.requireStatus(order, ['DRAFT']);
    const image = order.images.find((i) => i.id === imageId);
    if (image) {
      await this.prisma.orderImage.delete({ where: { id: imageId } });
      await this.storage.delete(image.storageKey).catch(() => undefined);
    }
    return this.get(patientId, id);
  }

  /** Le patient revoit sa propre ordonnance : lien signé de 60 secondes. */
  async imageUrl(
    patientId: string,
    id: string,
    imageId: string,
  ): Promise<{ url: string; expiresInSeconds: number }> {
    const order = await this.owned(patientId, id);
    const image = order.images.find((i) => i.id === imageId);
    if (!image) throw domainError(HttpStatus.NOT_FOUND, 'not_found', 'Photo introuvable.');
    return {
      url: await this.storage.getSignedUrl(image.storageKey, IMAGE_URL_SECONDS),
      expiresInSeconds: IMAGE_URL_SECONDS,
    };
  }

  // ── Transitions du patient ────────────────────────────────────────────────

  async submit(patientId: string, id: string): Promise<OrderView> {
    const order = await this.owned(patientId, id);
    this.requireStatus(order, ['DRAFT']);
    if (order.images.length === 0) {
      throw domainError(
        HttpStatus.UNPROCESSABLE_ENTITY,
        'prescription_required',
        'Joignez au moins une photo de votre ordonnance.',
      );
    }
    await this.pharmacies.approvedOrThrow(order.pharmacyId);
    await this.prisma.$transaction(async (tx) => {
      const locked = await this.lockOrFail(tx, id);
      await this.flow.move(
        tx,
        locked,
        'SUBMITTED',
        { kind: 'PATIENT', id: patientId },
        {
          submittedAt: new Date(),
        },
      );
    });
    await this.notifyPharmacy(order.pharmacyId, ORDER_TO_REVIEW_TEXT);
    return this.get(patientId, id);
  }

  async cancel(patientId: string, id: string): Promise<OrderView> {
    const order = await this.owned(patientId, id);
    if (!CANCELLABLE_BY_PATIENT.includes(order.status)) {
      throw domainError(
        HttpStatus.CONFLICT,
        'order_transition_invalid',
        'Cette commande ne peut plus être annulée.',
      );
    }
    const wasDraft = order.status === 'DRAFT';
    await this.prisma.$transaction(async (tx) => {
      const locked = await this.lockOrFail(tx, id);
      await this.cancelLiveQuote(tx, id, 'CANCELLED', patientId);
      await this.flow.move(tx, locked, 'CANCELLED', { kind: 'PATIENT', id: patientId });
    });
    // Un brouillon jamais envoyé n'a aucune raison de garder une ordonnance.
    if (wasDraft) await this.deleteImages(id);
    else await this.notifyPharmacy(order.pharmacyId, ORDER_CHANGED_TEXT);
    return this.get(patientId, id);
  }

  async acceptQuote(patientId: string, id: string, dto: AcceptQuoteDto): Promise<OrderView> {
    const order = await this.owned(patientId, id);
    this.requireStatus(order, ['QUOTE_SENT']);
    await this.prisma.$transaction(async (tx) => {
      const locked = await this.lockOrFail(tx, id);
      const quote = await tx.quote.findFirst({
        where: { orderId: id, status: 'SENT' },
        include: { lines: true },
      });
      if (!quote) {
        throw domainError(
          HttpStatus.CONFLICT,
          'order_transition_invalid',
          'Aucun devis à accepter.',
        );
      }
      if (quote.expiresAt.getTime() <= Date.now()) {
        throw domainError(HttpStatus.CONFLICT, 'quote_expired', 'Ce devis a expiré.');
      }
      if (equivalentConsentMissing(quote.lines, dto.acceptEquivalents)) {
        throw domainError(
          HttpStatus.UNPROCESSABLE_ENTITY,
          'equivalent_consent_required',
          'Le pharmacien propose un équivalent : il faut votre accord pour continuer.',
        );
      }
      if (dto.fulfillment === 'DELIVERY' && !quote.deliveryAllowed) {
        throw domainError(
          HttpStatus.UNPROCESSABLE_ENTITY,
          'delivery_not_allowed',
          'Ces médicaments ne sont pas livrés : choisissez le retrait en pharmacie.',
        );
      }
      await tx.quote.update({
        where: { id: quote.id },
        data: { status: 'ACCEPTED', respondedAt: new Date() },
      });
      await this.flow.move(
        tx,
        locked,
        'AWAITING_PAYMENT',
        { kind: 'PATIENT', id: patientId },
        {
          fulfillment: dto.fulfillment,
        },
      );
    });
    await this.notifyPharmacy(order.pharmacyId, ORDER_CHANGED_TEXT);
    return this.get(patientId, id);
  }

  /** Le patient refuse ce devis : le pharmacien peut en proposer un autre. */
  async declineQuote(patientId: string, id: string, dto: DeclineQuoteDto): Promise<OrderView> {
    const order = await this.owned(patientId, id);
    this.requireStatus(order, ['QUOTE_SENT']);
    await this.prisma.$transaction(async (tx) => {
      const locked = await this.lockOrFail(tx, id);
      await this.cancelLiveQuote(tx, id, 'DECLINED', patientId, dto.reason?.trim() || null);
      await this.flow.move(tx, locked, 'IN_REVIEW', { kind: 'PATIENT', id: patientId });
    });
    await this.notifyPharmacy(order.pharmacyId, ORDER_CHANGED_TEXT);
    return this.get(patientId, id);
  }

  // ── Tâches de fond ────────────────────────────────────────────────────────

  /** Devis dont la validité est passée : la commande expire, le stock mis de côté est libéré. */
  async expireQuotes(now = new Date()): Promise<number> {
    const due = await this.prisma.quote.findMany({
      where: { status: { in: ['SENT', 'ACCEPTED'] }, expiresAt: { lte: now } },
      select: { id: true, orderId: true },
      take: 200,
    });
    let expired = 0;
    for (const item of due) {
      try {
        const patientId = await this.prisma.$transaction(async (tx) => {
          const locked = await this.flow.lock(tx, item.orderId);
          if (!locked || (locked.status !== 'QUOTE_SENT' && locked.status !== 'AWAITING_PAYMENT')) {
            return null;
          }
          const quote = await tx.quote.findUnique({
            where: { id: item.id },
            include: { lines: true },
          });
          if (!quote || (quote.status !== 'SENT' && quote.status !== 'ACCEPTED')) return null;
          await tx.quote.update({
            where: { id: quote.id },
            data: { status: 'EXPIRED', respondedAt: now },
          });
          await this.stock.release(
            tx,
            quote.lines.map((l) => ({ stockItemId: l.stockItemId, quantity: l.quantity })),
            locked.id,
            null,
          );
          await this.flow.move(tx, locked, 'EXPIRED', { kind: 'SYSTEM', id: null });
          return locked.patientId;
        });
        if (patientId) {
          expired += 1;
          await this.notifications
            .notifyNeutral(patientId, { push: ORDER_UPDATED_TEXT })
            .catch(() => undefined);
        }
      } catch (error) {
        this.logger.error(
          { err: error instanceof Error ? error.message : 'erreur' },
          'expiration impossible',
        );
      }
    }
    return expired;
  }

  /**
   * Conservation limitée des ordonnances : effacées 90 jours après la fin de la commande ; un brouillon
   * laissé sans suite pendant 30 jours est annulé et ses photos effacées.
   */
  async purge(now = new Date()): Promise<{ purged: number; abandoned: number }> {
    const stale = await this.prisma.order.findMany({
      where: { status: 'DRAFT', updatedAt: { lt: new Date(now.getTime() - 30 * 86_400_000) } },
      select: { id: true },
      take: 100,
    });
    let abandoned = 0;
    for (const { id } of stale) {
      await this.prisma.$transaction(async (tx) => {
        const locked = await this.flow.lock(tx, id);
        if (locked?.status === 'DRAFT') {
          await this.flow.move(tx, locked, 'CANCELLED', { kind: 'SYSTEM', id: null });
        }
      });
      await this.deleteImages(id);
      abandoned += 1;
    }
    const old = await this.prisma.order.findMany({
      where: {
        status: { in: [...TERMINAL_STATUSES] },
        imagesPurgedAt: null,
        closedAt: { lt: new Date(now.getTime() - 90 * 86_400_000) },
      },
      select: { id: true },
      take: 100,
    });
    for (const { id } of old) await this.deleteImages(id);
    return { purged: old.length, abandoned };
  }

  // ── Interne ───────────────────────────────────────────────────────────────

  async deleteImages(orderId: string): Promise<void> {
    const images = await this.prisma.orderImage.findMany({ where: { orderId } });
    for (const image of images) await this.storage.delete(image.storageKey).catch(() => undefined);
    await this.prisma.$transaction([
      this.prisma.orderImage.deleteMany({ where: { orderId } }),
      this.prisma.order.update({ where: { id: orderId }, data: { imagesPurgedAt: new Date() } }),
    ]);
  }

  private async createRow(
    patientId: string,
    pharmacyId: string,
    note: string | null,
    renewedFromId: string | null,
  ): Promise<OrderRow> {
    for (let attempt = 0; attempt < 5; attempt += 1) {
      try {
        return await this.prisma.order.create({
          data: {
            reference: makeReference((max) => randomInt(max)),
            patientId,
            pharmacyId,
            patientNote: note,
            renewedFromId,
            events: { create: { toStatus: 'DRAFT', actorId: patientId, actorKind: 'PATIENT' } },
          },
          include: ORDER_INCLUDE,
        });
      } catch (error) {
        if (!isUnique(error)) throw error;
      }
    }
    throw domainError(HttpStatus.CONFLICT, 'reference_collision', 'Réessayez dans un instant.');
  }

  /** Libère le stock du devis encore « vivant » (envoyé ou accepté) et le clôt avec le statut donné. */
  private async cancelLiveQuote(
    tx: Parameters<Parameters<PrismaService['$transaction']>[0]>[0],
    orderId: string,
    status: 'DECLINED' | 'CANCELLED',
    actorId: string,
    declineReason: string | null = null,
  ): Promise<void> {
    const quote = await tx.quote.findFirst({
      where: { orderId, status: { in: ['SENT', 'ACCEPTED'] } },
      include: { lines: true },
    });
    if (!quote) return;
    await tx.quote.update({
      where: { id: quote.id },
      data: { status, respondedAt: new Date(), declineReason },
    });
    await this.stock.release(
      tx,
      quote.lines.map((l) => ({ stockItemId: l.stockItemId, quantity: l.quantity })),
      orderId,
      actorId,
    );
  }

  private async lockOrFail(
    tx: Parameters<Parameters<PrismaService['$transaction']>[0]>[0],
    id: string,
  ) {
    const locked = await this.flow.lock(tx, id);
    if (!locked) throw domainError(HttpStatus.NOT_FOUND, 'not_found', 'Commande introuvable.');
    return locked;
  }

  private requireStatus(order: { status: OrderStatusName }, allowed: OrderStatusName[]): void {
    if (!allowed.includes(order.status)) {
      throw domainError(
        HttpStatus.CONFLICT,
        'order_transition_invalid',
        isTerminal(order.status)
          ? 'Cette commande est terminée.'
          : 'Cette action n’est pas possible à cette étape de la commande.',
      );
    }
  }

  private async owned(patientId: string, id: string): Promise<OrderRow> {
    const row = await this.prisma.order.findFirst({
      where: { id, patientId },
      include: ORDER_INCLUDE,
    });
    if (!row) throw domainError(HttpStatus.NOT_FOUND, 'not_found', 'Commande introuvable.');
    return row;
  }

  private async views(rows: OrderRow[]): Promise<OrderView[]> {
    const pharmacies = await this.pharmacies.names([...new Set(rows.map((r) => r.pharmacyId))]);
    return rows.map((row) => {
      const p = pharmacies.get(row.pharmacyId);
      return orderView(row, {
        id: row.pharmacyId,
        name: p?.name ?? '',
        city: p?.city ?? '',
        district: p?.district ?? '',
        phone: p?.phone ?? '',
      });
    });
  }

  async notifyPharmacy(pharmacyId: string, text: string): Promise<void> {
    const ids = await this.pharmacies.memberIds(pharmacyId);
    await Promise.all(
      ids.map((id) => this.notifications.notifyNeutral(id, { push: text }).catch(() => undefined)),
    );
  }
}
