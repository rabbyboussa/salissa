export const PAYMENT_PROVIDER = Symbol('PAYMENT_PROVIDER');

export type PaymentStatus = 'PENDING' | 'SUCCEEDED' | 'FAILED' | 'REFUNDED';

export interface CreatePaymentInput {
  /** Unique par tentative de paiement : un rejeu renvoie le même résultat. */
  idempotencyKey: string;
  /** Entier, plus petite unité de la devise (XAF : le franc). Jamais de flottant. */
  amount: number;
  currency: string;
  reference: string;
}

export interface PaymentEvent {
  /** Identifiant d'événement du prestataire, pour la déduplication. */
  eventId: string;
  providerPaymentId: string;
  status: PaymentStatus;
  occurredAt: Date;
}

export interface PaymentProvider {
  createPayment(
    input: CreatePaymentInput,
  ): Promise<{ providerPaymentId: string; checkoutUrl: string }>;
  /** Le statut vient du prestataire, jamais du navigateur. */
  getStatus(providerPaymentId: string): Promise<PaymentStatus>;
  /** Vérifie la signature sur le corps brut ; lève une erreur si elle est invalide. */
  parseWebhook(rawBody: Buffer, headers: Record<string, string | undefined>): PaymentEvent;
  refund(providerPaymentId: string, amount: number, idempotencyKey: string): Promise<void>;
}
