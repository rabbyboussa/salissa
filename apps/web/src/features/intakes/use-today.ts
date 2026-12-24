import { useQuery, useQueryClient } from '@tanstack/vue-query';
import { computed, onMounted, onUnmounted, ref, watch } from 'vue';
import { ApiError } from '@/shared/api/http';
import { useSyncStore } from '@/stores/sync';
import { fetchToday, type TodayResponse } from './intakes-api';
import { offlineStore } from './offline-store';
import { overlayQueue } from './local-apply';
import { localDate } from './time';

export const TODAY_KEY = ['intakes', 'today'] as const;

interface TodayData extends TodayResponse {
  /** Vrai quand les données viennent du téléphone faute de réseau. */
  fromCache: boolean;
}

/** L'écran du jour : le serveur d'abord, le téléphone en secours, et les actions en attente appliquées par-dessus. */
export function useToday() {
  const sync = useSyncStore();
  const client = useQueryClient();
  const online = ref(typeof navigator === 'undefined' ? true : navigator.onLine);
  const now = ref(Date.now());

  const query = useQuery<TodayData>({
    queryKey: TODAY_KEY,
    queryFn: async ({ signal }) => {
      try {
        const fresh = await fetchToday(signal);
        await offlineStore.putToday(fresh);
        return { ...fresh, fromCache: false };
      } catch (error) {
        if (error instanceof ApiError && error.isNetwork) {
          const cached = await offlineStore.getToday();
          if (cached) return { ...cached, fromCache: true };
        }
        throw error;
      }
    },
    refetchInterval: 60_000,
    retry: 1,
  });

  const items = computed(() =>
    query.data.value ? overlayQueue(query.data.value.items, sync.queue) : [],
  );
  const timezone = computed(() => query.data.value?.timezone ?? 'Africa/Brazzaville');
  const today = computed(() => query.data.value?.date ?? '');
  const localDateOf = (iso: string) => localDate(iso, timezone.value);

  function refresh(): void {
    void client.invalidateQueries({ queryKey: TODAY_KEY });
  }

  function onOnline(): void {
    online.value = true;
    void sync.flush().finally(refresh);
  }
  function onOffline(): void {
    online.value = false;
  }
  let timer: ReturnType<typeof setInterval> | undefined;

  onMounted(() => {
    void sync.load().then(() => sync.flush());
    window.addEventListener('online', onOnline);
    window.addEventListener('offline', onOffline);
    // L'événement « online » n'est pas fiable partout : tant que des actions attendent, on réessaie aussi toutes les 5 s.
    timer = setInterval(() => {
      now.value = Date.now();
      if (sync.pendingCount > 0 && !sync.flushing) void sync.flush();
    }, 5_000);
  });
  onUnmounted(() => {
    window.removeEventListener('online', onOnline);
    window.removeEventListener('offline', onOffline);
    if (timer) clearInterval(timer);
  });
  // Après un envoi réussi, la réponse du serveur remplace le calcul local.
  watch(
    () => sync.syncedTick,
    () => refresh(),
  );

  return {
    query,
    items,
    timezone,
    today,
    now,
    online,
    fromCache: computed(() => query.data.value?.fromCache ?? false),
    localDateOf,
    refresh,
  };
}
