import { Controller, Get, UseGuards } from '@nestjs/common';
import { ApiTags, ApiOperation, ApiBearerAuth } from '@nestjs/swagger';
import { SalesService } from './sales.service';
import { JwtAuthGuard } from '../common/guards/jwt-auth.guard';

/**
 * SalesController — Phase 2 Implementation
 * Routes scaffolded and ready for Phase 2 business logic.
 */
@ApiTags('Sales')
@ApiBearerAuth('access-token')
@UseGuards(JwtAuthGuard)
@Controller({ path: 'sales', version: '1' })
export class SalesController {
  constructor(private readonly service: SalesService) {}

  @Get()
  @ApiOperation({ summary: 'List sales — Phase 2' })
  findAll() {
    return { message: 'Sales module ready — implementation coming in Phase 2', phase: 2 };
  }
}
