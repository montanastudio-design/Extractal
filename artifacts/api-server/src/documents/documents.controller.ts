import { Controller, Get, UseGuards } from '@nestjs/common';
import { ApiTags, ApiOperation, ApiBearerAuth } from '@nestjs/swagger';
import { DocumentsService } from './documents.service';
import { JwtAuthGuard } from '../common/guards/jwt-auth.guard';

/**
 * DocumentsController — Phase 2 Implementation
 * Routes scaffolded and ready for Phase 2 business logic.
 */
@ApiTags('Documents')
@ApiBearerAuth('access-token')
@UseGuards(JwtAuthGuard)
@Controller({ path: 'documents', version: '1' })
export class DocumentsController {
  constructor(private readonly service: DocumentsService) {}

  @Get()
  @ApiOperation({ summary: 'List documents — Phase 2' })
  findAll() {
    return { message: 'Documents module ready — implementation coming in Phase 2', phase: 2 };
  }
}
