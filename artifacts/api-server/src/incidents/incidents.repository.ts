import { Injectable } from '@nestjs/common';
import { PrismaService } from '../database/prisma.service';

/**
 * IncidentsRepository — Phase 2 Implementation
 * This module is scaffolded and ready for business logic in Phase 2.
 */
@Injectable()
export class IncidentsRepository {
  constructor(private readonly prisma: PrismaService) {}
}
