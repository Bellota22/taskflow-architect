export type TaskStatus = 'pending' | 'in_progress' | 'completed' | 'cancelled';
export type TaskPriority = 'low' | 'medium' | 'high';
export type ReportFormat = 'json' | 'csv';

export interface Task {
  id: string;
  title: string;
  description: string;
  status: TaskStatus;
  priority: TaskPriority;
  userId: string;
  createdAt: string;
  updatedAt: string;
  completedAt: string | null;
}

export interface Paginated<T> {
  data: T[];
  meta: {
    total: number;
    page: number;
    limit: number;
  };
}

export interface TaskFilters {
  status?: TaskStatus;
  priority?: TaskPriority;
  page: number;
  limit: number;
}

export interface CreateTaskInput {
  title: string;
  description?: string;
  priority?: TaskPriority;
}

export type UpdateTaskInput = Partial<CreateTaskInput>;

export interface Metrics {
  totalTasks: number;
  pending: number;
  inProgress: number;
  completed: number;
  cancelled: number;
  completionRate: number;
  averageResolutionMinutes: number | null;
  averageResolutionHours: number | null;
  byPriority: Record<TaskPriority, number>;
}

export interface ReportEnvelope {
  reportId: string;
  generatedAt: string;
  format: ReportFormat;
  metrics: Metrics;
  content?: string;
}

export interface ActivityEvent {
  eventId: string;
  type: string;
  occurredAt: string;
  taskId: string;
  title: string;
  status: string;
  priority: string;
}

export interface ActivitySnapshot {
  projection: { tasks: number };
  events: ActivityEvent[];
}

export interface AuthResponse {
  accessToken: string;
  tokenType: 'Bearer';
  expiresIn: number;
}

export interface User {
  id: string;
  email: string;
  name: string;
}

export interface LoginInput {
  email: string;
  password: string;
}

export interface RegisterInput extends LoginInput {
  name: string;
}

export type ApiErrorCode =
  | 'VALIDATION_ERROR'
  | 'UNAUTHORIZED'
  | 'FORBIDDEN'
  | 'NOT_FOUND'
  | 'CONFLICT'
  | 'INVALID_TRANSITION'
  | 'EMAIL_TAKEN'
  | 'WORKER_UNAVAILABLE'
  | 'INTERNAL_ERROR'
  | 'NETWORK_ERROR';
