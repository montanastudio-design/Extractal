import { Injectable } from '@nestjs/common';
import { EventEmitter2 } from '@nestjs/event-emitter';
import { DomainEvent, EventPublisher } from './interfaces/event.interface';
import { LoggingService } from '../logging/logging.service';

@Injectable()
export class EventsService implements EventPublisher {
  constructor(
    private readonly eventEmitter: EventEmitter2,
    private readonly logger: LoggingService,
  ) {}

  publish(event: DomainEvent): void {
    this.logger.debug(
      `Publishing event: ${event.eventType} for ${event.aggregateType}:${event.aggregateId}`,
      'EventsService',
    );
    this.eventEmitter.emit(event.eventType, event);
  }

  publishAll(events: DomainEvent[]): void {
    events.forEach((event) => this.publish(event));
  }

  createEvent(
    eventType: string,
    aggregateType: string,
    aggregateId: string,
    payload: Record<string, any>,
    metadata?: DomainEvent['metadata'],
  ): DomainEvent {
    return {
      eventType,
      aggregateType,
      aggregateId,
      occurredAt: new Date(),
      payload,
      metadata,
    };
  }
}
