import type { Prisma } from '../../generated/prisma/client';
import type { OrderStatusName } from './domain/order-state';

export interface QuoteLineView {
  id: string;
  label: string;
  kind: 'ITEM' | 'EQUIVALENT';
  substituteFor: string | null;
  quantity: number;
  unitPriceXaf: number;
  lineTotalXaf: number;
}

export interface QuoteView {
  id: string;
  version: number;
  status: 'SENT' | 'ACCEPTED' | 'DECLINED' | 'EXPIRED' | 'CANCELLED';
  totalXaf: number;
  deliveryAllowed: boolean;
  hasEquivalent: boolean;
  note: string | null;
  expiresAt: string;
  lines: QuoteLineView[];
}

export interface TimelineEntry {
  status: OrderStatusName;
  at: string;
}

export interface OrderView {
  id: string;
  reference: string;
  status: OrderStatusName;
  pharmacy: { id: string; name: string; city: string; district: string; phone: string };
  note: string | null;
  fulfillment: 'PICKUP' | 'DELIVERY' | null;
  refusalReason: string | null;
  renewedFromId: string | null;
  images: Array<{ id: string; position: number }>;
  quote: QuoteView | null;
  timeline: TimelineEntry[];
  createdAt: string;
  submittedAt: string | null;
}

export const ORDER_INCLUDE = {
  images: { orderBy: { position: 'asc' } },
  events: { orderBy: { createdAt: 'asc' } },
  quotes: {
    orderBy: { version: 'desc' },
    take: 1,
    include: { lines: { orderBy: { position: 'asc' } } },
  },
} satisfies Prisma.OrderInclude;

export type OrderRow = Prisma.OrderGetPayload<{ include: typeof ORDER_INCLUDE }>;

export function quoteView(quote: OrderRow['quotes'][number]): QuoteView {
  return {
    id: quote.id,
    version: quote.version,
    status: quote.status,
    totalXaf: quote.totalXaf,
    deliveryAllowed: quote.deliveryAllowed,
    hasEquivalent: quote.lines.some((l) => l.kind === 'EQUIVALENT'),
    note: quote.note,
    expiresAt: quote.expiresAt.toISOString(),
    lines: quote.lines.map((l) => ({
      id: l.id,
      label: l.label,
      kind: l.kind,
      substituteFor: l.substituteFor,
      quantity: l.quantity,
      unitPriceXaf: l.unitPriceXaf,
      lineTotalXaf: l.lineTotalXaf,
    })),
  };
}

export function orderView(
  row: OrderRow,
  pharmacy: { id: string; name: string; city: string; district: string; phone: string },
): OrderView {
  const quote = row.quotes[0];
  return {
    id: row.id,
    reference: row.reference,
    status: row.status,
    pharmacy,
    note: row.patientNote,
    fulfillment: row.fulfillment,
    refusalReason: row.refusalReason,
    renewedFromId: row.renewedFromId,
    images: row.images.map((i) => ({ id: i.id, position: i.position })),
    quote: quote ? quoteView(quote) : null,
    timeline: row.events.map((e) => ({ status: e.toStatus, at: e.createdAt.toISOString() })),
    createdAt: row.createdAt.toISOString(),
    submittedAt: row.submittedAt?.toISOString() ?? null,
  };
}
