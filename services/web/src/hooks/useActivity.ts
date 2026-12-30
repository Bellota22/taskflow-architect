import { useQuery } from '@tanstack/react-query';
import { request } from '../lib/api-client';
import type { ActivitySnapshot } from '../lib/types';
import { useAuth } from '../state/auth-context';

export function useActivity() {
  const { token } = useAuth();

  return useQuery({
    queryKey: ['activity'],
    queryFn: () => request<ActivitySnapshot>('/activity', {
      token: token ?? undefined,
    }),
    enabled: Boolean(token),
    refetchInterval: 3000,
  });
}
