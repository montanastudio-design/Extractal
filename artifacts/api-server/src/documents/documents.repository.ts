import { Injectable } from '@nestjs/common';
import { PrismaService } from '../database/prisma.service';

/**
 * DocumentsRepository — Phase 2 Implementation
 * This module is scaffolded and ready for business logic in Phase 2.
 */
@Injectable()
export class DocumentsRepository {
  constructor(private readonly prisma: PrismaService) {}
}
