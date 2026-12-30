export type TaskStatus = 'pending' | 'in_progress' | 'completed' | 'cancelled';
export type TaskPriority = 'low' | 'medium' | 'high';
export type TaskEventType =
  | 'task.created'
  | 'task.updated'
  | 'task.status_changed'
  | 'task.completed'
  | 'task.deleted';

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

export interface TaskDetailsUpdate {
  title?: string;
  description?: string;
  priority?: TaskPriority;
}

export class TaskEntity {
  private constructor(private state: Task) {}

  static reconstitute(task: Task): TaskEntity {
    TaskEntity.validate(task);
    return new TaskEntity({ ...task });
  }

  static create(task: Task): TaskEntity {
    return TaskEntity.reconstitute(task);
  }

  get id(): string { return this.state.id; }
  get title(): string { return this.state.title; }
  get description(): string { return this.state.description; }
  get status(): TaskStatus { return this.state.status; }
  get priority(): TaskPriority { return this.state.priority; }
  get userId(): string { return this.state.userId; }
  get createdAt(): string { return this.state.createdAt; }
  get updatedAt(): string { return this.state.updatedAt; }
  get completedAt(): string | null { return this.state.completedAt; }

  updateDetails(update: TaskDetailsUpdate, now: Date): void {
    const next: Task = {
      ...this.state,
      title: update.title === undefined ? this.state.title : update.title.trim(),
      description: update.description ?? this.state.description,
      priority: update.priority ?? this.state.priority,
      updatedAt: now.toISOString(),
    };
    TaskEntity.validate(next);
    this.state = next;
  }

  changeStatus(status: TaskStatus, completedAt: Date): void {
    this.state = {
      ...this.state,
      status,
      completedAt: status === 'completed' ? completedAt.toISOString() : this.state.completedAt,
      updatedAt: completedAt.toISOString(),
    };
  }

  toJSON(): Task {
    return { ...this.state };
  }

  private static validate(task: Task): void {
    if (!task.id || !task.userId) throw new Error('Task id and userId are required');
    if (task.title.trim().length < 1 || task.title.length > 120) {
      throw new Error('Task title must contain between 1 and 120 characters');
    }
    if (task.description.length > 1000) throw new Error('Task description cannot exceed 1000 characters');
    if (Number.isNaN(Date.parse(task.createdAt)) || Number.isNaN(Date.parse(task.updatedAt))) {
      throw new Error('Task timestamps must be valid ISO dates');
    }
    if (task.status !== 'completed' && task.completedAt !== null) {
      throw new Error('Only completed tasks can have completedAt');
    }
    if (task.status === 'completed' && task.completedAt === null) {
      throw new Error('Completed tasks require completedAt');
    }
  }
}
