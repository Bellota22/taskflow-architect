import type { ConfigService } from '@nestjs/config';
import type { RedisClientType } from 'redis';
import type { Clock } from '../clock/clock';
import { TaskEntity } from '../../tasks/domain/task';
import { TaskEventFactory } from './event-publisher';
import { EventPublisherFactory } from './event-publisher.factory';
import { HttpEventPublisher } from './http-event.publisher';
import { InMemoryEventPublisher } from './in-memory-event.publisher';
import { RedisStreamEventPublisher } from './redis-stream-event.publisher';
import { BestEffortEventPublisher } from './best-effort-event.publisher';

function factory(kind: string): EventPublisherFactory {
  const config = { getOrThrow: () => kind } as unknown as ConfigService;
  return new EventPublisherFactory(config, {} as RedisClientType);
}

describe('TaskEventFactory', () => {
  it('maps every task field into the contract payload', () => {
    const clock: Clock = { now: () => new Date('2026-01-01T00:00:00.000Z') };
    const task = TaskEntity.reconstitute({
      id: 'task-id', title: 'Task', description: '', status: 'pending', priority: 'high',
      userId: 'user-id', createdAt: '2026-01-01T00:00:00.000Z', updatedAt: '2026-01-01T00:00:00.000Z', completedAt: null,
    });
    const event = new TaskEventFactory(clock).create('task.created', task);
    expect(event).toEqual({
      eventId: expect.any(String), type: 'task.created', occurredAt: '2026-01-01T00:00:00.000Z',
      payload: { taskId: 'task-id', title: 'Task', status: 'pending', priority: 'high', createdAt: '2026-01-01T00:00:00.000Z', completedAt: null, userId: 'user-id' },
    });
  });
});

describe('EventPublisherFactory', () => {
  it.each([
    ['redis', RedisStreamEventPublisher],
    ['http', HttpEventPublisher],
    ['memory', InMemoryEventPublisher],
  ])('selects %s strategy', (kind, expected) => {
    expect(factory(kind).create()).toBeInstanceOf(expected);
  });
});

describe('BestEffortEventPublisher', () => {
  it('does not propagate broker failures', async () => {
    const delegate = { publish: jest.fn().mockRejectedValue(new Error('offline')) };
    const event = { type: 'task.created', payload: { taskId: 'id' } };
    await expect(new BestEffortEventPublisher(delegate).publish(event as never)).resolves.toBeUndefined();
    expect(delegate.publish).toHaveBeenCalled();
  });
});
