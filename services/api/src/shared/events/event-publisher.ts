import { randomUUID } from 'node:crypto';
import { Task, TaskEventType } from '../../tasks/domain/task';
import { Clock } from '../clock/clock';

export const EVENT_PUBLISHER = Symbol('EVENT_PUBLISHER');

export interface TaskEvent {
  eventId: string;
  type: TaskEventType;
  occurredAt: string;
  payload: {
    taskId: string;
    title: string;
    status: string;
    priority: string;
    createdAt: string;
    completedAt: string | null;
    userId: string;
  };
}

export interface EventPublisher {
  publish(event: TaskEvent): Promise<void>;
}

export class TaskEventFactory {
  constructor(private readonly clock: Clock) {}

  create(type: TaskEventType, task: Task): TaskEvent {
    return {
      eventId: randomUUID(),
      type,
      occurredAt: this.clock.now().toISOString(),
      payload: {
        taskId: task.id,
        title: task.title,
        status: task.status,
        priority: task.priority,
        createdAt: task.createdAt,
        completedAt: task.completedAt,
        userId: task.userId,
      },
    };
  }
}
