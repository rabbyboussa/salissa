export const DELIVERY_PROVIDER = Symbol('DELIVERY_PROVIDER');

export type DeliveryStatus = 'ASSIGNED' | 'IN_TRANSIT' | 'DELIVERED' | 'FAILED';

export interface CreateDeliveryInput {
  /** Numéro de colis opaque : le livreur ne voit jamais le contenu. */
  parcelNumber: string;
  address: { district: string; landmark: string; latitude?: number; longitude?: number };
  contactPhone: string;
}

export interface DeliveryProvider {
  create(input: CreateDeliveryInput): Promise<{ providerDeliveryId: string }>;
  getStatus(providerDeliveryId: string): Promise<DeliveryStatus>;
}
