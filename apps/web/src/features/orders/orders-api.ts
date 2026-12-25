import { apiGet, apiRequest } from '@/shared/api/http';

export type OrderStatus =
  | 'DRAFT'
  | 'SUBMITTED'
  | 'IN_REVIEW'
  | 'QUOTE_SENT'
  | 'AWAITING_PAYMENT'
  | 'PAID'
  | 'PREPARING'
  | 'READY'
  | 'OUT_FOR_DELIVERY'
  | 'DELIVERED'
  | 'PICKED_UP'
  | 'REFUSED'
  | 'EXPIRED'
  | 'CANCELLED'
  | 'DELIVERY_FAILED'
  | 'REFUNDED';

export type Fulfillment = 'PICKUP' | 'DELIVERY';

export interface QuoteLine {
  id: string;
  label: string;
  kind: 'ITEM' | 'EQUIVALENT';
  substituteFor: string | null;
  quantity: number;
  unitPriceXaf: number;
  lineTotalXaf: number;
}

export interface Quote {
  id: string;
  version: number;
  status: 'SENT' | 'ACCEPTED' | 'DECLINED' | 'EXPIRED' | 'CANCELLED';
  totalXaf: number;
  deliveryAllowed: boolean;
  hasEquivalent: boolean;
  note: string | null;
  expiresAt: string;
  lines: QuoteLine[];
}

export interface TimelineEntry {
  status: OrderStatus;
  at: string;
}

export interface PharmacyInfo {
  id: string;
  name: string;
  city: string;
  district: string;
  phone: string;
}

export interface Order {
  id: string;
  reference: string;
  status: OrderStatus;
  pharmacy: PharmacyInfo;
  note: string | null;
  fulfillment: Fulfillment | null;
  refusalReason: string | null;
  renewedFromId: string | null;
  images: Array<{ id: string; position: number }>;
  quote: Quote | null;
  timeline: TimelineEntry[];
  createdAt: string;
  submittedAt: string | null;
}

export interface Pharmacy {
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

export const ORDER_STATUSES_DONE: OrderStatus[] = [
  'REFUSED',
  'EXPIRED',
  'CANCELLED',
  'DELIVERED',
  'PICKED_UP',
  'REFUNDED',
];

export const ordersApi = {
  pharmacies: (q: string, signal?: AbortSignal) =>
    apiGet<{ items: Pharmacy[] }>(
      `/api/v1/pharmacies${q ? `?q=${encodeURIComponent(q)}` : ''}`,
      signal,
    ),
  list: (signal?: AbortSignal) =>
    apiGet<{ items: Order[]; nextCursor: string | null }>('/api/v1/orders', signal),
  get: (id: string, signal?: AbortSignal) => apiGet<Order>(`/api/v1/orders/${id}`, signal),
  create: (input: { pharmacyId: string; note?: string }) =>
    apiRequest<Order>('POST', '/api/v1/orders', input),
  update: (id: string, input: { pharmacyId?: string; note?: string }) =>
    apiRequest<Order>('PATCH', `/api/v1/orders/${id}`, input),
  addImage: (id: string, image: Blob) =>
    apiRequest<Order>('POST', `/api/v1/orders/${id}/images`, image),
  removeImage: (id: string, imageId: string) =>
    apiRequest<Order>('DELETE', `/api/v1/orders/${id}/images/${imageId}`),
  imageUrl: (id: string, imageId: string) =>
    apiGet<{ url: string; expiresInSeconds: number }>(`/api/v1/orders/${id}/images/${imageId}`),
  submit: (id: string) => apiRequest<Order>('POST', `/api/v1/orders/${id}/submit`, {}),
  cancel: (id: string) => apiRequest<Order>('POST', `/api/v1/orders/${id}/cancel`, {}),
  renew: (id: string) => apiRequest<Order>('POST', `/api/v1/orders/${id}/renew`, {}),
  accept: (id: string, input: { fulfillment: Fulfillment; acceptEquivalents: boolean }) =>
    apiRequest<Order>('POST', `/api/v1/orders/${id}/quote/accept`, input),
  decline: (id: string, reason?: string) =>
    apiRequest<Order>('POST', `/api/v1/orders/${id}/quote/decline`, reason ? { reason } : {}),
};

/** « 9 600 FCFA » : montants entiers, sans décimales. */
export function formatXaf(amount: number): string {
  return `${new Intl.NumberFormat('fr-FR').format(amount)} FCFA`;
}

export function formatMoment(iso: string): string {
  return new Date(iso).toLocaleString('fr-FR', { dateStyle: 'long', timeStyle: 'short' });
}

/** Photo redimensionnée avant l'envoi : une photo de téléphone dépasse vite la limite du serveur (6 Mo). */
export async function shrinkImage(file: File, maxSide = 1800): Promise<Blob> {
  if (file.size <= 3_000_000) return file;
  try {
    const bitmap = await createImageBitmap(file);
    const scale = Math.min(1, maxSide / Math.max(bitmap.width, bitmap.height));
    const canvas = document.createElement('canvas');
    canvas.width = Math.round(bitmap.width * scale);
    canvas.height = Math.round(bitmap.height * scale);
    canvas.getContext('2d')?.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
    const blob = await new Promise<Blob | null>((resolve) =>
      canvas.toBlob(resolve, 'image/jpeg', 0.85),
    );
    return blob ?? file;
  } catch {
    return file;
  }
}
