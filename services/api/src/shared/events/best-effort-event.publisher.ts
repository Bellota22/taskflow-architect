import { Logger } from '@nestjs/common';
import { EventPublisher, TaskEvent } from './event-publisher';

export class BestEffortEventPublisher implements EventPublisher {
  private readonly logger = new Logger(BestEffortEventPublisher.name);

  constructor(private readonly delegate: EventPublisher) {}

  async publish(event: TaskEvent): Promise<void> {
    try {
      await this.delegate.publish(event);
    } catch (error) {
      const message = error instanceof Error ? error.message : 'Unknown publisher error';
      this.logger.warn(`Could not publish ${event.type} for ${event.payload.taskId}: ${message}`);
    }
  }
}
