/**
 * Machine à états d'une commande. Toute transition passe par `canTransition` : l'état ne se change jamais
 * « à la main ». Les états après le paiement sont déclarés ici pour que le modèle soit complet, mais seuls
 * ceux de la phase 5 ont une entrée dans l'API (paiement et livraison arrivent en phase 6).
 */
export const ORDER_STATUSES = [
  'DRAFT',
  'SUBMITTED',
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
] as const;
export type OrderStatusName = (typeof ORDER_STATUSES)[number];

export type OrderActor = 'PATIENT' | 'PHARMACIST' | 'COURIER' | 'ADMIN' | 'SYSTEM';

const TABLE: Record<OrderStatusName, Partial<Record<OrderStatusName, readonly OrderActor[]>>> = {
  DRAFT: { SUBMITTED: ['PATIENT'], CANCELLED: ['PATIENT', 'SYSTEM'] },
  SUBMITTED: {
    IN_REVIEW: ['PHARMACIST'],
    REFUSED: ['PHARMACIST'],
    CANCELLED: ['PATIENT'],
  },
  IN_REVIEW: {
    QUOTE_SENT: ['PHARMACIST'],
    REFUSED: ['PHARMACIST'],
    CANCELLED: ['PATIENT'],
  },
  QUOTE_SENT: {
    AWAITING_PAYMENT: ['PATIENT'],
    IN_REVIEW: ['PATIENT'],
    EXPIRED: ['SYSTEM'],
    CANCELLED: ['PATIENT'],
  },
  AWAITING_PAYMENT: { PAID: ['SYSTEM'], EXPIRED: ['SYSTEM'], CANCELLED: ['PATIENT'] },
  PAID: { PREPARING: ['PHARMACIST'], REFUNDED: ['SYSTEM', 'ADMIN'] },
  PREPARING: { READY: ['PHARMACIST'], REFUNDED: ['SYSTEM', 'ADMIN'] },
  READY: {
    OUT_FOR_DELIVERY: ['COURIER', 'PHARMACIST'],
    PICKED_UP: ['PHARMACIST'],
    REFUNDED: ['SYSTEM', 'ADMIN'],
  },
  OUT_FOR_DELIVERY: { DELIVERED: ['COURIER'], DELIVERY_FAILED: ['COURIER'] },
  DELIVERY_FAILED: { OUT_FOR_DELIVERY: ['PHARMACIST'], REFUNDED: ['SYSTEM', 'ADMIN'] },
  DELIVERED: {},
  PICKED_UP: {},
  REFUSED: {},
  EXPIRED: {},
  CANCELLED: {},
  REFUNDED: {},
};

export function canTransition(
  from: OrderStatusName,
  to: OrderStatusName,
  actor: OrderActor,
): boolean {
  return TABLE[from][to]?.includes(actor) ?? false;
}

export const TERMINAL_STATUSES: readonly OrderStatusName[] = [
  'DELIVERED',
  'PICKED_UP',
  'REFUSED',
  'EXPIRED',
  'CANCELLED',
  'REFUNDED',
];

export const isTerminal = (status: OrderStatusName): boolean => TERMINAL_STATUSES.includes(status);

/** Aucun paiement tant que le pharmacien n'a pas validé l'ordonnance (devis envoyé puis accepté). */
export function isPayable(order: {
  status: OrderStatusName;
  prescriptionValidatedAt: Date | null;
}): boolean {
  return order.status === 'AWAITING_PAYMENT' && order.prescriptionValidatedAt !== null;
}

/** États où le patient peut encore tout annuler. */
export const CANCELLABLE_BY_PATIENT: readonly OrderStatusName[] = (
  Object.keys(TABLE) as OrderStatusName[]
).filter((from) => canTransition(from, 'CANCELLED', 'PATIENT'));
