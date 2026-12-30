import { Global, Module } from '@nestjs/common';
import { BestEffortEventPublisher } from './best-effort-event.publisher';
import { EVENT_PUBLISHER } from './event-publisher';
import { EventPublisherFactory } from './event-publisher.factory';

@Global()
@Module({
  providers: [
    EventPublisherFactory,
    {
      provide: EVENT_PUBLISHER,
      inject: [EventPublisherFactory],
      useFactory: (factory: EventPublisherFactory) =>
        new BestEffortEventPublisher(factory.create()),
    },
  ],
  exports: [EVENT_PUBLISHER, EventPublisherFactory],
})
export class EventsModule {}
