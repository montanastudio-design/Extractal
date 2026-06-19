import { Injectable } from '@nestjs/common';
import { SuppliersRepository } from './suppliers.repository';

/**
 * SuppliersService — Phase 2 Implementation
 * This module is scaffolded and ready for business logic in Phase 2.
 */
@Injectable()
export class SuppliersService {
  constructor(private readonly suppliersRepository: SuppliersRepository) {}
}
