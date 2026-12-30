import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { request } from '../lib/api-client';
import { buildTaskQuery } from '../lib/task-query';
import type {
  CreateTaskInput,
  Paginated,
  Task,
  TaskFilters,
  TaskStatus,
  UpdateTaskInput,
} from '../lib/types';
import { useAuth } from '../state/auth-context';

export function useTasks(filters: TaskFilters) {
  const { token } = useAuth();

  return useQuery({
    queryKey: ['tasks', filters],
    queryFn: () => request<Paginated<Task>>(`/tasks${buildTaskQuery(filters)}`, {
      token: token ?? undefined,
    }),
    enabled: Boolean(token),
  });
}

function useInvalidateTasks() {
  const queryClient = useQueryClient();
  return () => queryClient.invalidateQueries({ queryKey: ['tasks'] });
}

export function useCreateTask() {
  const { token } = useAuth();
  const invalidateTasks = useInvalidateTasks();

  return useMutation({
    mutationFn: (input: CreateTaskInput) => request<Task>('/tasks', {
      method: 'POST',
      body: input,
      token: token ?? undefined,
    }),
    onSuccess: invalidateTasks,
  });
}

export function useUpdateTask() {
  const { token } = useAuth();
  const invalidateTasks = useInvalidateTasks();

  return useMutation({
    mutationFn: ({ id, input }: { id: string; input: UpdateTaskInput }) => request<Task>(`/tasks/${id}`, {
      method: 'PATCH',
      body: input,
      token: token ?? undefined,
    }),
    onSuccess: invalidateTasks,
  });
}

export function useChangeTaskStatus() {
  const { token } = useAuth();
  const invalidateTasks = useInvalidateTasks();

  return useMutation({
    mutationFn: ({ id, status }: { id: string; status: TaskStatus }) => request<Task>(`/tasks/${id}/status`, {
      method: 'PATCH',
      body: { status },
      token: token ?? undefined,
    }),
    onSuccess: invalidateTasks,
  });
}

export function useDeleteTask() {
  const { token } = useAuth();
  const invalidateTasks = useInvalidateTasks();

  return useMutation({
    mutationFn: (id: string) => request<void>(`/tasks/${id}`, {
      method: 'DELETE',
      token: token ?? undefined,
    }),
    onSuccess: invalidateTasks,
  });
}
