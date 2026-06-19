import { Injectable } from '@nestjs/common';
import { SalesRepository } from './sales.repository';

/**
 * SalesService — Phase 2 Implementation
 * This module is scaffolded and ready for business logic in Phase 2.
 */
@Injectable()
export class SalesService {
  constructor(private readonly salesRepository: SalesRepository) {}
}
