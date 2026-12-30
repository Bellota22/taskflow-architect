import type {
  TaskFilters,
  TaskPage,
  TaskRepository,
} from '../domain/task.repository';
import type { TaskEntity } from '../domain/task';
import { TaskEntity as Entity } from '../domain/task';

export class InMemoryTaskRepository implements TaskRepository {
  private readonly tasks = new Map<string, TaskEntity>();

  async create(task: TaskEntity): Promise<void> {
    this.tasks.set(task.id, Entity.reconstitute(task.toJSON()));
  }

  async save(task: TaskEntity): Promise<void> {
    if (!this.tasks.has(task.id)) throw new Error('Cannot save a task that does not exist');
    await this.create(task);
  }

  async findByIdForUser(id: string, userId: string): Promise<TaskEntity | null> {
    const task = this.tasks.get(id);
    return task?.userId === userId ? Entity.reconstitute(task.toJSON()) : null;
  }

  async listForUser(userId: string, filters: TaskFilters): Promise<TaskPage> {
    const matching = [...this.tasks.values()]
      .filter((task) => task.userId === userId)
      .filter((task) => !filters.status || task.status === filters.status)
      .filter((task) => !filters.priority || task.priority === filters.priority)
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt) || b.id.localeCompare(a.id));
    const offset = (filters.page - 1) * filters.limit;
    return {
      data: matching.slice(offset, offset + filters.limit).map((task) => Entity.reconstitute(task.toJSON())),
      total: matching.length,
    };
  }

  async listAll(): Promise<TaskEntity[]> {
    return [...this.tasks.values()].map((task) => Entity.reconstitute(task.toJSON()));
  }

  async deleteForUser(id: string, userId: string): Promise<boolean> {
    const task = await this.findByIdForUser(id, userId);
    return task ? this.tasks.delete(id) : false;
  }
}
