import { MutationCache, QueryCache, QueryClient } from '@tanstack/react-query';
import { ApiError, notifyAuthExpired } from '../lib/api-client';

function handleAuthError(error: unknown): void {
  if (error instanceof ApiError && error.status === 401) notifyAuthExpired();
}

export const queryClient = new QueryClient({
  queryCache: new QueryCache({ onError: handleAuthError }),
  mutationCache: new MutationCache({ onError: handleAuthError }),
  defaultOptions: {
    queries: {
      retry: 1,
      staleTime: 30_000,
      refetchOnWindowFocus: false,
    },
  },
});
