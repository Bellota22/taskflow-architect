import type { Clock } from '../../shared/clock/clock';
import { TaskFactory } from './task.factory';
import { TaskEntity, type Task } from './task';

const fixedDate = new Date('2026-01-01T00:00:00.000Z');
const clock: Clock = { now: () => fixedDate };

function validTask(overrides: Partial<Task> = {}): Task {
  return {
    id: 'b5f12e02-0b42-4f2d-b7f7-caf26f234ee9',
    title: 'Ship API',
    description: '',
    status: 'pending',
    priority: 'medium',
    userId: '2bcff8dc-b99b-4f53-b81d-cdb8fd7e497b',
    createdAt: fixedDate.toISOString(),
    updatedAt: fixedDate.toISOString(),
    completedAt: null,
    ...overrides,
  };
}

describe('TaskFactory and TaskEntity', () => {
  it('creates a uuid task with defaults and fixed timestamps', () => {
    const task = new TaskFactory(clock).create({ title: '  Ship API  ', userId: validTask().userId }).toJSON();
    expect(task).toMatchObject({
      title: 'Ship API', description: '', status: 'pending', priority: 'medium',
      createdAt: fixedDate.toISOString(), updatedAt: fixedDate.toISOString(), completedAt: null,
    });
    expect(task.id).toMatch(/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/);
  });

  it('honors explicit description and priority', () => {
    const task = new TaskFactory(clock).create({ title: 'A', description: 'Detail', priority: 'high', userId: 'owner' });
    expect(task.toJSON()).toMatchObject({ description: 'Detail', priority: 'high' });
  });

  it('rejects blank and overlong titles', () => {
    expect(() => TaskEntity.reconstitute(validTask({ title: '' }))).toThrow('title');
    expect(() => TaskEntity.reconstitute(validTask({ title: 'x'.repeat(121) }))).toThrow('120');
  });

  it('rejects descriptions over 1000 characters', () => {
    expect(() => TaskEntity.reconstitute(validTask({ description: 'x'.repeat(1001) }))).toThrow('1000');
  });

  it('enforces completedAt only for completed tasks', () => {
    expect(() => TaskEntity.reconstitute(validTask({ completedAt: fixedDate.toISOString() }))).toThrow('Only completed');
    expect(() => TaskEntity.reconstitute(validTask({ status: 'completed' }))).toThrow('require completedAt');
  });

  it('updates details without changing identity or creation time', () => {
    const entity = TaskEntity.reconstitute(validTask());
    const later = new Date('2026-01-02T00:00:00.000Z');
    entity.updateDetails({ title: '  New title ', priority: 'low' }, later);
    expect(entity.toJSON()).toMatchObject({
      id: validTask().id, createdAt: fixedDate.toISOString(), title: 'New title', priority: 'low', updatedAt: later.toISOString(),
    });
  });

  it('sets completion and update timestamps when completed', () => {
    const entity = TaskEntity.reconstitute(validTask({ status: 'in_progress' }));
    const later = new Date('2026-01-02T00:00:00.000Z');
    entity.changeStatus('completed', later);
    expect(entity.toJSON()).toMatchObject({ status: 'completed', completedAt: later.toISOString(), updatedAt: later.toISOString() });
  });
});
