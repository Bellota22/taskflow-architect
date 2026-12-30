import type { TaskEntity, TaskPriority, TaskStatus } from './task';

export const TASK_REPOSITORY = Symbol('TASK_REPOSITORY');

export interface TaskFilters {
  status?: TaskStatus;
  priority?: TaskPriority;
  page: number;
  limit: number;
}

export interface TaskPage {
  data: TaskEntity[];
  total: number;
}

export interface TaskRepository {
  create(task: TaskEntity): Promise<void>;
  save(task: TaskEntity): Promise<void>;
  findByIdForUser(id: string, userId: string): Promise<TaskEntity | null>;
  listForUser(userId: string, filters: TaskFilters): Promise<TaskPage>;
  listAll(): Promise<TaskEntity[]>;
  deleteForUser(id: string, userId: string): Promise<boolean>;
}
