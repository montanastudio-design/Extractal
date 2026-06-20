import {
  Controller, Get, Post, Body,
  Query, UseGuards,
} from '@nestjs/common';
import {
  ApiTags, ApiOperation, ApiBearerAuth,
  ApiOkResponse, ApiCreatedResponse, ApiResponse,
} from '@nestjs/swagger';
import { InventoryService } from './inventory.service';
import { AdjustInventoryDto } from './dto/adjust-inventory.dto';
import { DamageInventoryDto } from './dto/damage-inventory.dto';
import { QueryInventoryDto } from './dto/query-inventory.dto';
import { QueryMovementDto } from './dto/query-movement.dto';
import { JwtAuthGuard } from '../common/guards/jwt-auth.guard';
import { RolesGuard } from '../common/guards/roles.guard';
import { Roles } from '../common/decorators/roles.decorator';
import { CurrentUser } from '../common/decorators/current-user.decorator';

@ApiTags('Inventory')
@ApiBearerAuth('access-token')
@UseGuards(JwtAuthGuard, RolesGuard)
@Controller({ path: 'inventory', version: '1' })
export class InventoryController {
  constructor(private readonly inventoryService: InventoryService) {}

  // ─── SNAPSHOTS ──────────────────────────────────────────────

  @Get()
  @ApiOperation({
    summary: 'List current inventory snapshots',
    description:
      'Returns current stock quantities per Variant × Location. ' +
      'Filter by variantId, locationId, or inStock=true for non-zero records only.',
  })
  @ApiOkResponse({ description: 'Paginated inventory snapshot list' })
  findAll(@Query() query: QueryInventoryDto) {
    return this.inventoryService.findAll(query);
  }

  // ─── MOVEMENTS (AUDIT TRAIL) ─────────────────────────────────

  @Get('movements')
  @ApiOperation({
    summary: 'List inventory movements',
    description:
      'Immutable audit trail of all stock changes (RECEIPT, SALE, DAMAGE, ADJUSTMENT_*, etc.). ' +
      'Filter by variantId, locationId, lotId, or movement type.',
  })
  @ApiOkResponse({ description: 'Paginated movement list' })
  findMovements(@Query() query: QueryMovementDto) {
    return this.inventoryService.findMovements(query);
  }

  // ─── ADJUSTMENTS ────────────────────────────────────────────

  @Post('adjust')
  @Roles('SUPER_ADMIN', 'ADMIN', 'MANAGER')
  @ApiOperation({
    summary: 'Adjust inventory',
    description:
      'POSITIVE: increases stock (e.g. stocktake found extra units). No lot required. ' +
      'NEGATIVE: decreases stock using FIFO lot consumption. Creates one movement per lot consumed.',
  })
  @ApiCreatedResponse({ description: 'Adjustment applied — returns movements and new stock quantity' })
  @ApiResponse({ status: 404, description: 'Variant or Location not found' })
  @ApiResponse({ status: 422, description: 'Insufficient stock for negative adjustment' })
  adjust(@Body() dto: AdjustInventoryDto, @CurrentUser('id') userId: string) {
    return this.inventoryService.adjust(dto, userId);
  }

  // ─── DAMAGE ─────────────────────────────────────────────────

  @Post('damage')
  @Roles('SUPER_ADMIN', 'ADMIN', 'MANAGER')
  @ApiOperation({
    summary: 'Register inventory damage',
    description:
      'Reduces stock by consuming the oldest available lots first (FIFO). ' +
      'Creates one DAMAGE movement per lot consumed. Notes (reason) are required.',
  })
  @ApiCreatedResponse({ description: 'Damage recorded — returns movements and new stock quantity' })
  @ApiResponse({ status: 404, description: 'Variant or Location not found' })
  @ApiResponse({ status: 422, description: 'Insufficient stock to cover damage quantity' })
  registerDamage(@Body() dto: DamageInventoryDto, @CurrentUser('id') userId: string) {
    return this.inventoryService.registerDamage(dto, userId);
  }
}
