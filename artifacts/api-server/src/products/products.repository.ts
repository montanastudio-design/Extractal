import { Injectable } from '@nestjs/common';
import { PrismaService } from '../database/prisma.service';

/**
 * ProductsRepository — Phase 2 Implementation
 * This module is scaffolded and ready for business logic in Phase 2.
 */
@Injectable()
export class ProductsRepository {
  constructor(private readonly prisma: PrismaService) {}
}
