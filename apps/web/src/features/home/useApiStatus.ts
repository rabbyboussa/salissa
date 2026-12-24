import { useQuery } from '@tanstack/vue-query';
import { apiGet } from '@/shared/api/http';

export function useApiStatus() {
  return useQuery({
    queryKey: ['api', 'version'],
    queryFn: ({ signal }) =>
      apiGet<{ name: string; apiVersion: string }>('/api/v1/version', signal),
    retry: 1,
  });
}
