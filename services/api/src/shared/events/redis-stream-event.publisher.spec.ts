import type { ConfigService } from '@nestjs/config';
import type { RedisClientType } from 'redis';
import { RedisStreamEventPublisher } from './redis-stream-event.publisher';

describe('RedisStreamEventPublisher', () => {
  it('uses XADD with approximate MAXLEN and one JSON event field', async () => {
    const xAdd = jest.fn().mockResolvedValue('1-1');
    const redis = { xAdd } as unknown as RedisClientType;
    const config = { getOrThrow: () => 'taskflow:events' } as unknown as ConfigService;
    const event = { eventId: 'id', type: 'task.created', payload: {} };
    await new RedisStreamEventPublisher(redis, config).publish(event as never);
    expect(xAdd).toHaveBeenCalledWith(
      'taskflow:events', '*', { event: JSON.stringify(event) },
      { TRIM: { strategy: 'MAXLEN', strategyModifier: '~', threshold: 10000 } },
    );
  });
});
