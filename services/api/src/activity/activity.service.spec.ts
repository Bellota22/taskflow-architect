import { ConfigService } from '@nestjs/config';
import type { RedisClientType } from 'redis';
import { ActivityService } from './activity.service';

describe('ActivityService', () => {
  const config = {
    getOrThrow: jest.fn().mockReturnValue('taskflow:events'),
    get: jest.fn().mockReturnValue(undefined),
  } as unknown as ConfigService;

  const event = (overrides: Record<string, unknown> = {}) => JSON.stringify({
    eventId: 'e1',
    type: 'task.created',
    occurredAt: '2026-12-30T15:00:00.000Z',
    payload: {
      taskId: 't1',
      title: 'Escribir README',
      status: 'pending',
      priority: 'high',
      createdAt: '2026-12-30T15:00:00.000Z',
      completedAt: null,
      userId: 'u1',
    },
    ...overrides,
  });

  it('maps the newest stream entries and reads the projection size', async () => {
    const redis = {
      xRevRange: jest.fn().mockResolvedValue([
        { id: '2-0', message: { event: event({ eventId: 'e2', type: 'task.completed' }) } },
        { id: '1-0', message: { event: event() } },
      ]),
      hLen: jest.fn().mockResolvedValue(3),
    } as unknown as RedisClientType;
    const service = new ActivityService(redis, config);

    const snapshot = await service.latest();

    expect(redis.xRevRange).toHaveBeenCalledWith('taskflow:events', '+', '-', { COUNT: 15 });
    expect(redis.hLen).toHaveBeenCalledWith('taskflow:projection');
    expect(snapshot.projection).toEqual({ tasks: 3 });
    expect(snapshot.events.map((item) => item.type)).toEqual(['task.completed', 'task.created']);
    expect(snapshot.events[0]).toEqual({
      eventId: 'e2',
      type: 'task.completed',
      occurredAt: '2026-12-30T15:00:00.000Z',
      taskId: 't1',
      title: 'Escribir README',
      status: 'pending',
      priority: 'high',
    });
  });

  it('skips malformed or incomplete entries instead of failing', async () => {
    const redis = {
      xRevRange: jest.fn().mockResolvedValue([
        { id: '3-0', message: { event: 'not-json' } },
        { id: '2-0', message: { event: JSON.stringify({ type: 'task.created' }) } },
        { id: '1-0', message: {} },
      ]),
      hLen: jest.fn().mockResolvedValue(0),
    } as unknown as RedisClientType;
    const service = new ActivityService(redis, config);

    const snapshot = await service.latest();

    expect(snapshot).toEqual({ projection: { tasks: 0 }, events: [] });
  });
});
