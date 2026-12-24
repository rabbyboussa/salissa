import { createPinia, setActivePinia } from 'pinia';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { ApiError } from '@/shared/api/http';

const postEvents = vi.fn();
vi.mock('@/features/intakes/intakes-api', () => ({ postEvents: (e: unknown) => postEvents(e) }));
vi.mock('@/features/intakes/offline-store', () => ({
  offlineStore: {
    queue: () => Promise.resolve([]),
    enqueue: () => Promise.resolve(),
    dequeue: () => Promise.resolve(),
    clear: () => Promise.resolve(),
  },
}));

import { useSyncStore } from './sync';

const event = (id: string) => ({
  eventId: id,
  intakeId: 'i1',
  type: 'TAKE' as const,
  occurredAt: '2027-01-04T08:00:00.000Z',
});

describe('file d’envoi', () => {
  beforeEach(() => {
    setActivePinia(createPinia());
    postEvents.mockReset();
  });

  it('réessaie après un envoi à vide (régression : la promesse restait figée)', async () => {
    const sync = useSyncStore();
    await sync.flush(); // file vide
    postEvents.mockRejectedValueOnce(new ApiError(0, 'network_error'));
    await sync.enqueue(event('e1')); // lance un premier envoi, qui échoue (hors connexion)
    await vi.waitFor(() => expect(sync.flushing).toBe(false));
    expect(postEvents).toHaveBeenCalledTimes(1);
    expect(sync.pendingCount).toBe(1); // rien n'est perdu hors connexion
    postEvents.mockResolvedValue({ results: [{ eventId: 'e1', outcome: 'applied' }] });
    await sync.flush();
    expect(sync.pendingCount).toBe(0);
    expect(postEvents).toHaveBeenLastCalledWith([event('e1')]);
  });

  it('écarte un lot refusé définitivement sans bloquer la suite', async () => {
    const sync = useSyncStore();
    postEvents.mockRejectedValueOnce(new ApiError(400, 'validation_failed'));
    await sync.enqueue(event('e1'));
    await sync.flush();
    expect(sync.pendingCount).toBe(0);
    expect(sync.rejected).toBe(1);
  });
});
