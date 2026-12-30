import { Inject, Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import type { RedisClientType } from 'redis';
import { REDIS_CLIENT } from '../shared/redis/redis.constants';

export interface ActivityEvent {
  eventId: string;
  type: string;
  occurredAt: string;
  taskId: string;
  title: string;
  status: string;
  priority: string;
}

export interface ActivitySnapshot {
  projection: { tasks: number };
  events: ActivityEvent[];
}

interface StreamEntry {
  id: string;
  message: Record<string, string>;
}

interface RawEvent {
  eventId?: unknown;
  type?: unknown;
  occurredAt?: unknown;
  payload?: Record<string, unknown>;
}

const DEFAULT_PROJECTION_KEY = 'taskflow:projection';
const DEFAULT_LIMIT = 15;

@Injectable()
export class ActivityService {
  constructor(
    @Inject(REDIS_CLIENT) private readonly redis: RedisClientType,
    private readonly config: ConfigService,
  ) {}

  async latest(limit: number = DEFAULT_LIMIT): Promise<ActivitySnapshot> {
    const stream = this.config.getOrThrow<string>('EVENTS_STREAM');
    const projectionKey = this.config.get<string>('PROJECTION_KEY') ?? DEFAULT_PROJECTION_KEY;

    const entries = (await this.redis.xRevRange(stream, '+', '-', {
      COUNT: limit,
    })) as unknown as StreamEntry[];

    const events: ActivityEvent[] = [];
    for (const entry of entries) {
      const event = this.parseEvent(entry);
      if (event) events.push(event);
    }

    const tasks = await this.redis.hLen(projectionKey);
    return { projection: { tasks }, events };
  }

  private parseEvent(entry: StreamEntry): ActivityEvent | null {
    const raw = entry.message?.event;
    if (typeof raw !== 'string') return null;

    let parsed: RawEvent;
    try {
      parsed = JSON.parse(raw) as RawEvent;
    } catch {
      return null;
    }

    const payload = (parsed.payload ?? {}) as Record<string, unknown>;
    if (typeof parsed.eventId !== 'string' || typeof parsed.type !== 'string') return null;

    return {
      eventId: parsed.eventId,
      type: parsed.type,
      occurredAt: typeof parsed.occurredAt === 'string' ? parsed.occurredAt : '',
      taskId: typeof payload.taskId === 'string' ? payload.taskId : '',
      title: typeof payload.title === 'string' ? payload.title : '',
      status: typeof payload.status === 'string' ? payload.status : '',
      priority: typeof payload.priority === 'string' ? payload.priority : '',
    };
  }
}
