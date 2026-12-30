import { Inject, Injectable } from '@nestjs/common';
import { CLOCK, type Clock } from '../../shared/clock/clock';
import { TaskNotFoundError } from '../../shared/errors/domain-errors';
import {
  EVENT_PUBLISHER,
  TaskEventFactory,
  type EventPublisher,
} from '../../shared/events/event-publisher';
import { TaskFactory } from '../domain/task.factory';
import { TaskStatusTransitionPolicy } from '../domain/task-status-transition.policy';
import { TASK_REPOSITORY, type TaskFilters, type TaskRepository } from '../domain/task.repository';
import type { Task, TaskDetailsUpdate, TaskEntity, TaskPriority, TaskStatus } from '../domain/task';

abstract class TaskUseCase {
  protected constructor(
    protected readonly repository: TaskRepository,
    protected readonly publisher: EventPublisher,
    protected readonly clock: Clock,
  ) {}

  protected async publish(type: Parameters<TaskEventFactory['create']>[0], task: TaskEntity): Promise<void> {
    await this.publisher.publish(new TaskEventFactory(this.clock).create(type, task));
  }

  protected async ownedTask(id: string, userId: string): Promise<TaskEntity> {
    const task = await this.repository.findByIdForUser(id, userId);
    if (!task) throw new TaskNotFoundError(id);
    return task;
  }
}

@Injectable()
export class CreateTaskUseCase extends TaskUseCase {
  constructor(
    @Inject(TASK_REPOSITORY) repository: TaskRepository,
    @Inject(EVENT_PUBLISHER) publisher: EventPublisher,
    @Inject(CLOCK) clock: Clock,
    private readonly factory: TaskFactory,
  ) { super(repository, publisher, clock); }

  async execute(input: { title: string; description?: string; priority?: TaskPriority; userId: string }): Promise<Task> {
    const task = this.factory.create(input);
    await this.repository.create(task);
    await this.publish('task.created', task);
    return task.toJSON();
  }
}

@Injectable()
export class ListTasksUseCase extends TaskUseCase {
  constructor(
    @Inject(TASK_REPOSITORY) repository: TaskRepository,
    @Inject(EVENT_PUBLISHER) publisher: EventPublisher,
    @Inject(CLOCK) clock: Clock,
  ) { super(repository, publisher, clock); }

  async execute(userId: string, filters: TaskFilters): Promise<{
    data: Task[];
    meta: { total: number; page: number; limit: number };
  }> {
    const result = await this.repository.listForUser(userId, filters);
    return {
      data: result.data.map((task) => task.toJSON()),
      meta: { total: result.total, page: filters.page, limit: filters.limit },
    };
  }
}

@Injectable()
export class GetTaskUseCase extends TaskUseCase {
  constructor(
    @Inject(TASK_REPOSITORY) repository: TaskRepository,
    @Inject(EVENT_PUBLISHER) publisher: EventPublisher,
    @Inject(CLOCK) clock: Clock,
  ) { super(repository, publisher, clock); }

  async execute(id: string, userId: string): Promise<Task> {
    return (await this.ownedTask(id, userId)).toJSON();
  }
}

@Injectable()
export class UpdateTaskUseCase extends TaskUseCase {
  constructor(
    @Inject(TASK_REPOSITORY) repository: TaskRepository,
    @Inject(EVENT_PUBLISHER) publisher: EventPublisher,
    @Inject(CLOCK) clock: Clock,
  ) { super(repository, publisher, clock); }

  async execute(id: string, userId: string, update: TaskDetailsUpdate): Promise<Task> {
    const task = await this.ownedTask(id, userId);
    task.updateDetails(update, this.clock.now());
    await this.repository.save(task);
    await this.publish('task.updated', task);
    return task.toJSON();
  }
}

@Injectable()
export class ChangeTaskStatusUseCase extends TaskUseCase {
  constructor(
    @Inject(TASK_REPOSITORY) repository: TaskRepository,
    @Inject(EVENT_PUBLISHER) publisher: EventPublisher,
    @Inject(CLOCK) clock: Clock,
    private readonly policy: TaskStatusTransitionPolicy,
  ) { super(repository, publisher, clock); }

  async execute(id: string, userId: string, status: TaskStatus): Promise<Task> {
    const task = await this.ownedTask(id, userId);
    const previous = task.status;
    this.policy.assertAllowed(previous, status);
    task.changeStatus(status, this.clock.now());
    await this.repository.save(task);
    await this.publish(status === 'completed' ? 'task.completed' : 'task.status_changed', task);
    return task.toJSON();
  }
}

@Injectable()
export class DeleteTaskUseCase extends TaskUseCase {
  constructor(
    @Inject(TASK_REPOSITORY) repository: TaskRepository,
    @Inject(EVENT_PUBLISHER) publisher: EventPublisher,
    @Inject(CLOCK) clock: Clock,
  ) { super(repository, publisher, clock); }

  async execute(id: string, userId: string): Promise<void> {
    const task = await this.ownedTask(id, userId);
    if (!(await this.repository.deleteForUser(id, userId))) throw new TaskNotFoundError(id);
    await this.publish('task.deleted', task);
  }
}

@Injectable()
export class GetTasksSnapshotUseCase {
  constructor(@Inject(TASK_REPOSITORY) private readonly repository: TaskRepository) {}

  async execute(): Promise<{ tasks: Task[] }> {
    return { tasks: (await this.repository.listAll()).map((task) => task.toJSON()) };
  }
}
