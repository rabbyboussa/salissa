import { useQuery, useQueryClient } from '@tanstack/vue-query';
import { computed } from 'vue';
import { settingsApi } from '@/features/treatments/treatments-api';

const KEY = 'salissa.simpleMode';

function hint(): boolean {
  try {
    return localStorage.getItem(KEY) === '1';
  } catch {
    return false;
  }
}

/**
 * Mode simplifié du patient : trois actions seulement. Le réglage vit sur le serveur ; on en garde un indice
 * sur l'appareil (simple confort d'affichage, aucune donnée de santé) pour ne pas clignoter au démarrage ni hors connexion.
 */
export function useSimpleMode() {
  const client = useQueryClient();
  const settings = useQuery({
    queryKey: ['settings', 'reminders'],
    queryFn: ({ signal }) => settingsApi.get(signal),
    staleTime: 5 * 60_000,
    retry: 0,
  });
  const simple = computed(() => {
    const value = settings.data.value?.simpleMode;
    if (value === undefined) return hint();
    try {
      localStorage.setItem(KEY, value ? '1' : '0');
    } catch {
      // stockage indisponible : le réglage serveur reste la référence
    }
    return value;
  });

  async function set(value: boolean): Promise<void> {
    await settingsApi.update({ simpleMode: value });
    await client.invalidateQueries({ queryKey: ['settings'] });
  }
  return { simple, set };
}
