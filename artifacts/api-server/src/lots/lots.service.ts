import { Injectable } from '@nestjs/common';
import { LotsRepository } from './lots.repository';

/**
 * LotsService — Phase 2 Implementation
 * This module is scaffolded and ready for business logic in Phase 2.
 */
@Injectable()
export class LotsService {
  constructor(private readonly lotsRepository: LotsRepository) {}
}
