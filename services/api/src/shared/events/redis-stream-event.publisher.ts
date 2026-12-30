import { Inject, Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import type { RedisClientType } from 'redis';
import { REDIS_CLIENT } from '../redis/redis.constants';
import { EventPublisher, TaskEvent } from './event-publisher';

@Injectable()
export class RedisStreamEventPublisher implements EventPublisher {
  constructor(
    @Inject(REDIS_CLIENT) private readonly redis: RedisClientType,
    private readonly config: ConfigService,
  ) {}

  async publish(event: TaskEvent): Promise<void> {
    const stream = this.config.getOrThrow<string>('EVENTS_STREAM');
    await this.redis.xAdd(stream, '*', { event: JSON.stringify(event) }, {
      TRIM: { strategy: 'MAXLEN', strategyModifier: '~', threshold: 10_000 },
    });
  }
}
