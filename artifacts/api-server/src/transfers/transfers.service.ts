import { Injectable } from '@nestjs/common';
import { TransfersRepository } from './transfers.repository';

/**
 * TransfersService — Phase 2 Implementation
 * This module is scaffolded and ready for business logic in Phase 2.
 */
@Injectable()
export class TransfersService {
  constructor(private readonly transfersRepository: TransfersRepository) {}
}
