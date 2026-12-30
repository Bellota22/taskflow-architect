import { Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { EventPublisher, TaskEvent } from './event-publisher';

@Injectable()
export class HttpEventPublisher implements EventPublisher {
  constructor(private readonly config: ConfigService) {}

  async publish(event: TaskEvent): Promise<void> {
    const baseUrl = this.config.getOrThrow<string>('WORKER_URL');
    const response = await fetch(`${baseUrl}/events`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify(event),
      signal: AbortSignal.timeout(5_000),
    });
    if (!response.ok) throw new Error(`Worker returned HTTP ${response.status}`);
  }
}
