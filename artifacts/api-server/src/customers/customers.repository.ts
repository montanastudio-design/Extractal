import { Injectable } from '@nestjs/common';
import { PrismaService } from '../database/prisma.service';

/**
 * CustomersRepository — Phase 2 Implementation
 * This module is scaffolded and ready for business logic in Phase 2.
 */
@Injectable()
export class CustomersRepository {
  constructor(private readonly prisma: PrismaService) {}
}
