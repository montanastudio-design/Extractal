import { Injectable } from '@nestjs/common';
import { CashRegistersRepository } from './cash-registers.repository';

/**
 * CashRegistersService — Phase 2 Implementation
 * This module is scaffolded and ready for business logic in Phase 2.
 */
@Injectable()
export class CashRegistersService {
  constructor(private readonly cashregistersRepository: CashRegistersRepository) {}
}
