export interface DomainEvent {
  eventType: string;
  aggregateId: string;
  aggregateType: string;
  occurredAt: Date;
  payload: Record<string, any>;
  metadata?: {
    userId?: string;
    correlationId?: string;
    causationId?: string;
  };
}

export interface EventPublisher {
  publish(event: DomainEvent): void | Promise<void>;
  publishAll(events: DomainEvent[]): void | Promise<void>;
}
