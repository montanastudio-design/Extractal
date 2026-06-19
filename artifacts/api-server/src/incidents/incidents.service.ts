import { Injectable } from '@nestjs/common';
import { IncidentsRepository } from './incidents.repository';

/**
 * IncidentsService — Phase 2 Implementation
 * This module is scaffolded and ready for business logic in Phase 2.
 */
@Injectable()
export class IncidentsService {
  constructor(private readonly incidentsRepository: IncidentsRepository) {}
}
