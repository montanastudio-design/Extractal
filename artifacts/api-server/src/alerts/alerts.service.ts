import { Injectable } from '@nestjs/common';
import { AlertsRepository } from './alerts.repository';

/**
 * AlertsService — Phase 2 Implementation
 * This module is scaffolded and ready for business logic in Phase 2.
 */
@Injectable()
export class AlertsService {
  constructor(private readonly alertsRepository: AlertsRepository) {}
}
