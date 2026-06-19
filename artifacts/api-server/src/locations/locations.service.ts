import { Injectable } from '@nestjs/common';
import { LocationsRepository } from './locations.repository';

/**
 * LocationsService — Phase 2 Implementation
 * This module is scaffolded and ready for business logic in Phase 2.
 */
@Injectable()
export class LocationsService {
  constructor(private readonly locationsRepository: LocationsRepository) {}
}
