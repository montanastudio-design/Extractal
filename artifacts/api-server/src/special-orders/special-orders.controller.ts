import { Controller, Get, UseGuards } from '@nestjs/common';
import { ApiTags, ApiOperation, ApiBearerAuth } from '@nestjs/swagger';
import { SpecialOrdersService } from './special-orders.service';
import { JwtAuthGuard } from '../common/guards/jwt-auth.guard';

/**
 * SpecialOrdersController — Phase 2 Implementation
 * Routes scaffolded and ready for Phase 2 business logic.
 */
@ApiTags('SpecialOrders')
@ApiBearerAuth('access-token')
@UseGuards(JwtAuthGuard)
@Controller({ path: 'special-orders', version: '1' })
export class SpecialOrdersController {
  constructor(private readonly service: SpecialOrdersService) {}

  @Get()
  @ApiOperation({ summary: 'List special-orders — Phase 2' })
  findAll() {
    return { message: 'SpecialOrders module ready — implementation coming in Phase 2', phase: 2 };
  }
}
