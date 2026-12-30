import type { Clock } from '../../shared/clock/clock';
import { InvalidTransitionError, TaskNotFoundError } from '../../shared/errors/domain-errors';
import { InMemoryEventPublisher } from '../../shared/events/in-memory-event.publisher';
import { TaskFactory } from '../domain/task.factory';
import { TaskStatusTransitionPolicy } from '../domain/task-status-transition.policy';
import { InMemoryTaskRepository } from '../infrastructure/in-memory-task.repository';
import {
  ChangeTaskStatusUseCase,
  CreateTaskUseCase,
  DeleteTaskUseCase,
  GetTasksSnapshotUseCase,
  GetTaskUseCase,
  ListTasksUseCase,
  UpdateTaskUseCase,
} from './task-use-cases';

describe('task use cases', () => {
  const owner = 'owner-1';
  const other = 'owner-2';
  let repository: InMemoryTaskRepository;
  let publisher: InMemoryEventPublisher;
  let clock: Clock;
  let create: CreateTaskUseCase;
  let changeStatus: ChangeTaskStatusUseCase;

  beforeEach(() => {
    repository = new InMemoryTaskRepository();
    publisher = new InMemoryEventPublisher();
    clock = { now: () => new Date('2026-01-01T00:00:00.000Z') };
    const factory = new TaskFactory(clock);
    create = new CreateTaskUseCase(repository, publisher, clock, factory);
    changeStatus = new ChangeTaskStatusUseCase(repository, publisher, clock, new TaskStatusTransitionPolicy());
  });

  it('creates an owned task and emits task.created', async () => {
    const task = await create.execute({ title: 'Write tests', userId: owner });
    expect(await repository.findByIdForUser(task.id, owner)).not.toBeNull();
    expect(publisher.events).toHaveLength(1);
    expect(publisher.events[0]).toMatchObject({ type: 'task.created', payload: { taskId: task.id, userId: owner } });
  });

  it('lists only owned tasks with filters and pagination metadata', async () => {
    await create.execute({ title: 'Owned low', priority: 'low', userId: owner });
    await create.execute({ title: 'Owned high', priority: 'high', userId: owner });
    await create.execute({ title: 'Other', priority: 'high', userId: other });
    const list = new ListTasksUseCase(repository, publisher, clock);
    const result = await list.execute(owner, { priority: 'high', page: 1, limit: 1 });
    expect(result.data).toHaveLength(1);
    expect(result.data[0]).toMatchObject({ title: 'Owned high', userId: owner });
    expect(result.meta).toEqual({ total: 1, page: 1, limit: 1 });
  });

  it('gets an owned task', async () => {
    const task = await create.execute({ title: 'Read me', userId: owner });
    await expect(new GetTaskUseCase(repository, publisher, clock).execute(task.id, owner)).resolves.toEqual(task);
  });

  it('hides another user task as not found', async () => {
    const task = await create.execute({ title: 'Private', userId: owner });
    await expect(new GetTaskUseCase(repository, publisher, clock).execute(task.id, other)).rejects.toBeInstanceOf(TaskNotFoundError);
  });

  it('updates details and emits task.updated', async () => {
    const task = await create.execute({ title: 'Old', userId: owner });
    const updated = await new UpdateTaskUseCase(repository, publisher, clock)
      .execute(task.id, owner, { title: 'New', description: 'Changed', priority: 'high' });
    expect(updated).toMatchObject({ title: 'New', description: 'Changed', priority: 'high' });
    expect(publisher.events.at(-1)?.type).toBe('task.updated');
  });

  it('does not update another user task', async () => {
    const task = await create.execute({ title: 'Old', userId: owner });
    await expect(new UpdateTaskUseCase(repository, publisher, clock).execute(task.id, other, { title: 'Hack' }))
      .rejects.toBeInstanceOf(TaskNotFoundError);
  });

  it('emits task.status_changed for a non-completed transition', async () => {
    const task = await create.execute({ title: 'Start', userId: owner });
    await changeStatus.execute(task.id, owner, 'in_progress');
    expect(publisher.events.at(-1)?.type).toBe('task.status_changed');
  });

  it('emits task.completed with completedAt', async () => {
    const task = await create.execute({ title: 'Finish', userId: owner });
    await changeStatus.execute(task.id, owner, 'in_progress');
    const completed = await changeStatus.execute(task.id, owner, 'completed');
    expect(completed.completedAt).toBe('2026-01-01T00:00:00.000Z');
    expect(publisher.events.at(-1)).toMatchObject({ type: 'task.completed', payload: { status: 'completed', completedAt: completed.completedAt } });
  });

  it('rejects an invalid transition without saving or publishing', async () => {
    const task = await create.execute({ title: 'No shortcuts', userId: owner });
    const eventCount = publisher.events.length;
    await expect(changeStatus.execute(task.id, owner, 'completed')).rejects.toBeInstanceOf(InvalidTransitionError);
    expect((await repository.findByIdForUser(task.id, owner))?.status).toBe('pending');
    expect(publisher.events).toHaveLength(eventCount);
  });

  it('deletes only an owned task and emits task.deleted', async () => {
    const task = await create.execute({ title: 'Delete', userId: owner });
    const remove = new DeleteTaskUseCase(repository, publisher, clock);
    await expect(remove.execute(task.id, other)).rejects.toBeInstanceOf(TaskNotFoundError);
    await remove.execute(task.id, owner);
    expect(await repository.findByIdForUser(task.id, owner)).toBeNull();
    expect(publisher.events.at(-1)?.type).toBe('task.deleted');
  });

  it('returns an all-user internal snapshot', async () => {
    await create.execute({ title: 'One', userId: owner });
    await create.execute({ title: 'Two', userId: other });
    const snapshot = await new GetTasksSnapshotUseCase(repository).execute();
    expect(snapshot.tasks).toHaveLength(2);
    expect(snapshot.tasks.map((task) => task.userId).sort()).toEqual([owner, other]);
  });
});
