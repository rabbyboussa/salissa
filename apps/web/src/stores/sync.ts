import { defineStore } from 'pinia';
import { computed, ref } from 'vue';
import { postEvents, type IntakeEvent } from '@/features/intakes/intakes-api';
import { offlineStore } from '@/features/intakes/offline-store';
import type { QueuedEvent } from '@/features/intakes/local-apply';
import { ApiError } from '@/shared/api/http';

/**
 * File d'envoi des actions du patient (prise, report, saut, annulation).
 * Chaque action est d'abord écrite sur le téléphone, puis envoyée : une coupure de réseau ne fait rien perdre,
 * et un renvoi ne crée jamais de doublon (le serveur reconnaît l'identifiant de l'événement).
 */
/** Une erreur « la demande elle-même est mauvaise » ne se corrigera pas en réessayant. */
function isPermanentRefusal(error: ApiError): boolean {
  return error.status >= 400 && error.status < 500 && ![401, 403, 408, 429].includes(error.status);
}

export const useSyncStore = defineStore('sync', () => {
  const queue = ref<QueuedEvent[]>([]);
  const flushing = ref(false);
  /** Nombre d'actions refusées par le serveur au dernier envoi (ex. prise déjà clôturée). */
  const rejected = ref(0);
  /** Incrémenté après chaque envoi réussi : les écrans rechargent alors leurs données. */
  const syncedTick = ref(0);

  const pendingCount = computed(() => queue.value.length);
  let inFlight: Promise<void> | undefined;

  async function load(): Promise<void> {
    queue.value = await offlineStore.queue();
  }

  async function enqueue(
    event: IntakeEvent,
    asNeededInfo?: QueuedEvent['asNeededInfo'],
  ): Promise<void> {
    const entry: QueuedEvent = asNeededInfo ? { event, asNeededInfo } : { event };
    queue.value = [...queue.value, entry];
    try {
      await offlineStore.enqueue(entry);
    } catch {
      // Stockage local indisponible : la file reste en mémoire pour cette visite.
    }
    void flush();
  }

  /** Envoie la file dans l'ordre. S'arrête sans rien perdre au premier problème de réseau. */
  function flush(): Promise<void> {
    if (inFlight) return inFlight;
    const run = (async () => {
      flushing.value = true;
      try {
        while (queue.value.length > 0) {
          const batch = queue.value.slice(0, 100);
          const { results } = await postEvents(batch.map((entry) => entry.event));
          rejected.value += results.filter((result) => result.outcome === 'rejected').length;
          const sent = batch.map((entry) => entry.event.eventId);
          await offlineStore.dequeue(sent);
          queue.value = queue.value.filter((entry) => !sent.includes(entry.event.eventId));
          syncedTick.value += 1;
        }
      } catch (error) {
        if (!(error instanceof ApiError)) throw error;
        if (isPermanentRefusal(error)) {
          // Lot invalide : on l'écarte pour qu'il ne bloque pas les actions suivantes, et on le signale.
          const dropped = queue.value.slice(0, 100);
          rejected.value += dropped.length;
          const ids = dropped.map((entry) => entry.event.eventId);
          await offlineStore.dequeue(ids);
          queue.value = queue.value.filter((entry) => !ids.includes(entry.event.eventId));
        }
        // Sinon (réseau coupé, session expirée, serveur occupé) : on réessaiera plus tard, rien n'est perdu.
      } finally {
        flushing.value = false;
      }
    })();
    // Libérer APRÈS l'affectation : si la file est vide, `run` se termine avant que `inFlight` soit posé.
    inFlight = run.finally(() => {
      inFlight = undefined;
    });
    return inFlight;
  }

  function acknowledgeRejected(): void {
    rejected.value = 0;
  }

  function reset(): void {
    queue.value = [];
    rejected.value = 0;
  }

  return {
    queue,
    flushing,
    rejected,
    syncedTick,
    pendingCount,
    load,
    enqueue,
    flush,
    acknowledgeRejected,
    reset,
  };
});
