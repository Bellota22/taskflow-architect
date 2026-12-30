import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { request } from '../lib/api-client';
import type { ReportEnvelope, ReportFormat } from '../lib/types';
import { useAuth } from '../state/auth-context';

export function useGenerateReport() {
  const { token } = useAuth();
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: (format: ReportFormat) => request<ReportEnvelope>('/reports', {
      method: 'POST',
      body: { format },
      token: token ?? undefined,
    }),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ['reports', 'latest'] }),
  });
}

export function useLatestReport(format: ReportFormat) {
  const { token } = useAuth();

  return useQuery({
    queryKey: ['reports', 'latest', format],
    queryFn: () => request<ReportEnvelope>(`/reports/latest?format=${format}`, {
      token: token ?? undefined,
    }),
    enabled: false,
  });
}
