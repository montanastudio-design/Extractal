import { Injectable } from '@nestjs/common';
import { FinanceRepository } from './finance.repository';

/**
 * FinanceService — Phase 2 Implementation
 * This module is scaffolded and ready for business logic in Phase 2.
 */
@Injectable()
export class FinanceService {
  constructor(private readonly financeRepository: FinanceRepository) {}
}
