import { Controller, Get, UseGuards } from '@nestjs/common';
import { ApiTags, ApiOperation, ApiBearerAuth } from '@nestjs/swagger';
import { FinanceService } from './finance.service';
import { JwtAuthGuard } from '../common/guards/jwt-auth.guard';

/**
 * FinanceController — Phase 2 Implementation
 * Routes scaffolded and ready for Phase 2 business logic.
 */
@ApiTags('Finance')
@ApiBearerAuth('access-token')
@UseGuards(JwtAuthGuard)
@Controller({ path: 'finance', version: '1' })
export class FinanceController {
  constructor(private readonly service: FinanceService) {}

  @Get()
  @ApiOperation({ summary: 'List finance — Phase 2' })
  findAll() {
    return { message: 'Finance module ready — implementation coming in Phase 2', phase: 2 };
  }
}
