import { Injectable } from '@nestjs/common';
import { PurchasesRepository } from './purchases.repository';

/**
 * PurchasesService — Phase 2 Implementation
 * This module is scaffolded and ready for business logic in Phase 2.
 */
@Injectable()
export class PurchasesService {
  constructor(private readonly purchasesRepository: PurchasesRepository) {}
}
