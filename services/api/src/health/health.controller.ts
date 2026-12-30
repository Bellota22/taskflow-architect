import { Controller, Get, Inject } from '@nestjs/common';
import type { Pool } from 'pg';
import type { RedisClientType } from 'redis';
import { PG_POOL } from '../shared/database/database.constants';
import { Public } from '../shared/http/public.decorator';
import { REDIS_CLIENT } from '../shared/redis/redis.constants';

@Public()
@Controller('health')
export class HealthController {
  constructor(
    @Inject(PG_POOL) private readonly pool: Pool,
    @Inject(REDIS_CLIENT) private readonly redis: RedisClientType,
  ) {}

  @Get()
  async check(): Promise<{ status: 'ok'; db: 'up' | 'down'; redis: 'up' | 'down' }> {
    const [database, redis] = await Promise.allSettled([
      this.pool.query('SELECT 1'),
      this.redis.ping(),
    ]);
    return {
      status: 'ok',
      db: database.status === 'fulfilled' ? 'up' : 'down',
      redis: redis.status === 'fulfilled' && redis.value === 'PONG' ? 'up' : 'down',
    };
  }
}
