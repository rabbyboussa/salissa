import { useQuery } from '@tanstack/vue-query';
import { computed } from 'vue';
import { settingsApi } from '@/features/treatments/treatments-api';

/** Fuseau du patient (ses réglages), pour écrire les heures comme il les vit. */
export function usePatientTimezone() {
  const settings = useQuery({
    queryKey: ['settings', 'reminders'],
    queryFn: ({ signal }) => settingsApi.get(signal),
    staleTime: 5 * 60_000,
  });
  return computed(() => settings.data.value?.timezone ?? 'Africa/Brazzaville');
}
