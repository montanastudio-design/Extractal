import { Controller, Get, UseGuards } from '@nestjs/common';
import { ApiTags, ApiOperation, ApiBearerAuth } from '@nestjs/swagger';
import { PurchasesService } from './purchases.service';
import { JwtAuthGuard } from '../common/guards/jwt-auth.guard';

/**
 * PurchasesController — Phase 2 Implementation
 * Routes scaffolded and ready for Phase 2 business logic.
 */
@ApiTags('Purchases')
@ApiBearerAuth('access-token')
@UseGuards(JwtAuthGuard)
@Controller({ path: 'purchases', version: '1' })
export class PurchasesController {
  constructor(private readonly service: PurchasesService) {}

  @Get()
  @ApiOperation({ summary: 'List purchases — Phase 2' })
  findAll() {
    return { message: 'Purchases module ready — implementation coming in Phase 2', phase: 2 };
  }
}
