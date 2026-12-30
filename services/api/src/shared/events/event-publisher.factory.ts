import { Inject, Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import type { RedisClientType } from 'redis';
import { EnvironmentVariables } from '../config/env.validation';
import { REDIS_CLIENT } from '../redis/redis.constants';
import { EventPublisher } from './event-publisher';
import { HttpEventPublisher } from './http-event.publisher';
import { InMemoryEventPublisher } from './in-memory-event.publisher';
import { RedisStreamEventPublisher } from './redis-stream-event.publisher';

@Injectable()
export class EventPublisherFactory {
  constructor(
    private readonly config: ConfigService,
    @Inject(REDIS_CLIENT) private readonly redis: RedisClientType,
  ) {}

  create(): EventPublisher {
    switch (this.config.getOrThrow<EnvironmentVariables['EVENT_PUBLISHER']>('EVENT_PUBLISHER')) {
      case 'redis':
        return new RedisStreamEventPublisher(this.redis, this.config);
      case 'http':
        return new HttpEventPublisher(this.config);
      case 'memory':
        return new InMemoryEventPublisher();
    }
  }
}
