import { InvalidTransitionError } from '../../shared/errors/domain-errors';
import type { TaskStatus } from './task';

export class TaskStatusTransitionPolicy {
  private readonly allowed: Record<TaskStatus, readonly TaskStatus[]> = {
    pending: ['in_progress', 'cancelled'],
    in_progress: ['completed', 'cancelled'],
    completed: [],
    cancelled: [],
  };

  assertAllowed(from: TaskStatus, to: TaskStatus): void {
    if (!this.allowed[from].includes(to)) throw new InvalidTransitionError(from, to);
  }
}
