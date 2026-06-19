import { Injectable } from '@nestjs/common';
import { CustomersRepository } from './customers.repository';

/**
 * CustomersService — Phase 2 Implementation
 * This module is scaffolded and ready for business logic in Phase 2.
 */
@Injectable()
export class CustomersService {
  constructor(private readonly customersRepository: CustomersRepository) {}
}
