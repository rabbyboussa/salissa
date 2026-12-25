import { apiGet, apiRequest } from '@/shared/api/http';
import type { OrderStatus, Pharmacy, Quote } from '@/features/orders/orders-api';

export interface StockItem {
  id: string;
  name: string;
  unitPriceXaf: number;
  onHand: number;
  reserved: number;
  available: number;
  active: boolean;
}

export interface QueueItem {
  id: string;
  reference: string;
  status: OrderStatus;
  patientFirstName: string;
  imageCount: number;
  submittedAt: string | null;
  totalXaf: number | null;
}

export interface PharmacistOrder extends QueueItem {
  patientName: string | null;
  note: string | null;
  images: Array<{ id: string; position: number }>;
  fulfillment: 'PICKUP' | 'DELIVERY' | null;
  refusalReason: string | null;
  quote: Quote | null;
  timeline: Array<{ status: OrderStatus; at: string }>;
}

export interface QuoteLineInput {
  stockItemId: string;
  quantity: number;
  kind: 'ITEM' | 'EQUIVALENT';
  substituteFor?: string;
}

export interface Excluded {
  id: string;
  name: string;
  active: boolean;
}

export type QueueScope = 'todo' | 'waiting' | 'done';

export const pharmacyApi = {
  mine: (signal?: AbortSignal) => apiGet<Pharmacy>('/api/v1/pharmacy', signal),
  settings: (
    input: Partial<
      Pick<Pharmacy, 'name' | 'city' | 'district' | 'landmark' | 'phone' | 'quoteValidityHours'>
    >,
  ) => apiRequest<Pharmacy>('PATCH', '/api/v1/pharmacy', input),
  setHours: (hours: Pharmacy['hours']) =>
    apiRequest<Pharmacy>('PUT', '/api/v1/pharmacy/hours', { hours }),
  addDuty: (fromDate: string, toDate: string) =>
    apiRequest<Pharmacy>('POST', '/api/v1/pharmacy/duties', { fromDate, toDate }),
  removeDuty: (id: string) => apiRequest<Pharmacy>('DELETE', `/api/v1/pharmacy/duties/${id}`),
  stock: (signal?: AbortSignal) => apiGet<{ items: StockItem[] }>('/api/v1/pharmacy/stock', signal),
  addStock: (input: { name: string; unitPriceXaf: number; quantity: number }) =>
    apiRequest<StockItem>('POST', '/api/v1/pharmacy/stock', input),
  updateStock: (id: string, input: { name?: string; unitPriceXaf?: number; active?: boolean }) =>
    apiRequest<StockItem>('PATCH', `/api/v1/pharmacy/stock/${id}`, input),
  adjustStock: (id: string, kind: 'RESTOCK' | 'ADJUSTMENT', delta: number) =>
    apiRequest<StockItem>('POST', `/api/v1/pharmacy/stock/${id}/adjust`, { kind, delta }),
  queue: (scope: QueueScope, signal?: AbortSignal) =>
    apiGet<{ items: QueueItem[]; nextCursor: string | null }>(
      `/api/v1/pharmacy/orders?scope=${scope}`,
      signal,
    ),
  order: (id: string, signal?: AbortSignal) =>
    apiGet<PharmacistOrder>(`/api/v1/pharmacy/orders/${id}`, signal),
  startReview: (id: string) =>
    apiRequest<PharmacistOrder>('POST', `/api/v1/pharmacy/orders/${id}/start-review`, {}),
  imageUrl: (id: string, imageId: string) =>
    apiGet<{ url: string; expiresInSeconds: number }>(
      `/api/v1/pharmacy/orders/${id}/images/${imageId}`,
    ),
  sendQuote: (id: string, lines: QuoteLineInput[], note?: string) =>
    apiRequest<PharmacistOrder>('POST', `/api/v1/pharmacy/orders/${id}/quote`, {
      lines,
      ...(note ? { note } : {}),
    }),
  refuse: (id: string, reason: string) =>
    apiRequest<PharmacistOrder>('POST', `/api/v1/pharmacy/orders/${id}/refuse`, { reason }),
};

export const adminApi = {
  pharmacies: (signal?: AbortSignal) =>
    apiGet<{ items: Array<Pharmacy & { members: number }> }>('/api/v1/admin/pharmacies', signal),
  create: (input: {
    name: string;
    city: string;
    district: string;
    phone: string;
    landmark?: string;
  }) => apiRequest<Pharmacy>('POST', '/api/v1/admin/pharmacies', input),
  setStatus: (id: string, status: 'APPROVED' | 'SUSPENDED') =>
    apiRequest<Pharmacy>('PUT', `/api/v1/admin/pharmacies/${id}/status`, { status }),
  addMember: (id: string, phone: string) =>
    apiRequest<void>('POST', `/api/v1/admin/pharmacies/${id}/members`, { phone }),
  excluded: (signal?: AbortSignal) =>
    apiGet<{ items: Excluded[] }>('/api/v1/admin/excluded-medications', signal),
  addExcluded: (name: string) =>
    apiRequest<Excluded>('POST', '/api/v1/admin/excluded-medications', { name }),
  setExcluded: (id: string, active: boolean) =>
    apiRequest<Excluded>('PUT', `/api/v1/admin/excluded-medications/${id}`, { active }),
};
