import { Injectable } from '@nestjs/common';
import { NotificationsRepository } from './notifications.repository';

/**
 * NotificationsService — Phase 2 Implementation
 * This module is scaffolded and ready for business logic in Phase 2.
 */
@Injectable()
export class NotificationsService {
  constructor(private readonly notificationsRepository: NotificationsRepository) {}
}
