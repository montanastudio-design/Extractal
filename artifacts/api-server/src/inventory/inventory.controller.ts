import { Controller, Get, UseGuards } from '@nestjs/common';
import { ApiTags, ApiOperation, ApiBearerAuth } from '@nestjs/swagger';
import { InventoryService } from './inventory.service';
import { JwtAuthGuard } from '../common/guards/jwt-auth.guard';

/**
 * InventoryController — Phase 2 Implementation
 * Routes scaffolded and ready for Phase 2 business logic.
 */
@ApiTags('Inventory')
@ApiBearerAuth('access-token')
@UseGuards(JwtAuthGuard)
@Controller({ path: 'inventory', version: '1' })
export class InventoryController {
  constructor(private readonly service: InventoryService) {}

  @Get()
  @ApiOperation({ summary: 'List inventory — Phase 2' })
  findAll() {
    return { message: 'Inventory module ready — implementation coming in Phase 2', phase: 2 };
  }
}
