import type { TaskFilters } from './types';

export function buildTaskQuery(filters: TaskFilters): string {
  const params = new URLSearchParams();

  if (filters.status) params.set('status', filters.status);
  if (filters.priority) params.set('priority', filters.priority);
  params.set('page', String(filters.page));
  params.set('limit', String(filters.limit));

  return `?${params.toString()}`;
}
