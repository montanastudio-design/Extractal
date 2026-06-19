import { Injectable } from '@nestjs/common';
import { UnitsRepository } from './units.repository';

/**
 * UnitsService — Phase 2 Implementation
 * This module is scaffolded and ready for business logic in Phase 2.
 */
@Injectable()
export class UnitsService {
  constructor(private readonly unitsRepository: UnitsRepository) {}
}
