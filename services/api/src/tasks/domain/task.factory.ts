import { Inject, Injectable } from '@nestjs/common';
import { randomUUID } from 'node:crypto';
import { CLOCK, type Clock } from '../../shared/clock/clock';
import { TaskEntity, type Task, type TaskPriority } from './task';

@Injectable()
export class TaskFactory {
  constructor(@Inject(CLOCK) private readonly clock: Clock) {}

  create(input: { title: string; description?: string; priority?: TaskPriority; userId: string }): TaskEntity {
    const now = this.clock.now().toISOString();
    return TaskEntity.create({
      id: randomUUID(),
      title: input.title.trim(),
      description: input.description ?? '',
      status: 'pending',
      priority: input.priority ?? 'medium',
      userId: input.userId,
      createdAt: now,
      updatedAt: now,
      completedAt: null,
    });
  }

  reconstitute(task: Task): TaskEntity {
    return TaskEntity.reconstitute(task);
  }
}
