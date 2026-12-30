import { Injectable } from '@nestjs/common';
import { EventPublisher, TaskEvent } from './event-publisher';

@Injectable()
export class InMemoryEventPublisher implements EventPublisher {
  readonly events: TaskEvent[] = [];

  async publish(event: TaskEvent): Promise<void> {
    this.events.push(structuredClone(event));
  }
}
