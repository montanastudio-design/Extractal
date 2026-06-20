import {
  Controller, Get, Post, Patch, Body, Param,
  Query, UseGuards, ParseUUIDPipe,
} from '@nestjs/common';
import {
  ApiTags, ApiOperation, ApiBearerAuth, ApiParam,
  ApiCreatedResponse, ApiOkResponse, ApiResponse,
} from '@nestjs/swagger';
import { PurchasesService } from './purchases.service';
import { CreatePurchaseDto } from './dto/create-purchase.dto';
import { ReceivePurchaseDto } from './dto/receive-purchase.dto';
import { QueryPurchaseDto } from './dto/query-purchase.dto';
import { JwtAuthGuard } from '../common/guards/jwt-auth.guard';
import { RolesGuard } from '../common/guards/roles.guard';
import { Roles } from '../common/decorators/roles.decorator';
import { CurrentUser } from '../common/decorators/current-user.decorator';

@ApiTags('Purchases')
@ApiBearerAuth('access-token')
@UseGuards(JwtAuthGuard, RolesGuard)
@Controller({ path: 'purchases', version: '1' })
export class PurchasesController {
  constructor(private readonly purchasesService: PurchasesService) {}

  @Get()
  @ApiOperation({
    summary: 'List purchases',
    description: 'Filter by supplierId or status. Returns full purchase with items and supplier.',
  })
  @ApiOkResponse({ description: 'Paginated purchase list' })
  findAll(@Query() query: QueryPurchaseDto) {
    return this.purchasesService.findAll(query);
  }

  @Get(':id')
  @ApiOperation({ summary: 'Get purchase by ID (with all items)' })
  @ApiParam({ name: 'id', format: 'uuid' })
  findOne(@Param('id', ParseUUIDPipe) id: string) {
    return this.purchasesService.findById(id);
  }

  @Post()
  @Roles('SUPER_ADMIN', 'ADMIN', 'MANAGER')
  @ApiOperation({
    summary: 'Create purchase order',
    description:
      'Creates a purchase order in DRAFT status. ' +
      'This DOES NOT create inventory, lots, or movements. ' +
      'Inventory only enters the system during receiving (POST /purchases/:id/receive).',
  })
  @ApiCreatedResponse({ description: 'Purchase created in DRAFT status' })
  @ApiResponse({ status: 404, description: 'Supplier or Variant not found' })
  @ApiResponse({ status: 422, description: 'Supplier inactive or validation error' })
  create(@Body() dto: CreatePurchaseDto, @CurrentUser('id') userId: string) {
    return this.purchasesService.create(dto, userId);
  }

  @Patch(':id/approve')
  @Roles('SUPER_ADMIN', 'ADMIN', 'MANAGER')
  @ApiOperation({
    summary: 'Approve purchase order',
    description: 'Transitions purchase from DRAFT → APPROVED. Only approved purchases can receive stock.',
  })
  @ApiParam({ name: 'id', format: 'uuid' })
  @ApiResponse({ status: 422, description: 'Purchase is not in DRAFT status' })
  approve(@Param('id', ParseUUIDPipe) id: string, @CurrentUser('id') userId: string) {
    return this.purchasesService.approve(id, userId);
  }

  @Post(':id/receive')
  @Roles('SUPER_ADMIN', 'ADMIN', 'MANAGER')
  @ApiOperation({
    summary: 'Receive stock against a purchase item',
    description:
      'Receives physical goods against a purchase order line. ' +
      'Creates a Lot with the item\'s unit cost, records an inventory RECEIPT movement, and updates the stock snapshot. ' +
      'Supports partial receiving — you can call this endpoint multiple times until fully received. ' +
      'Purchase status auto-advances: APPROVED → PARTIALLY_RECEIVED → RECEIVED.',
  })
  @ApiParam({ name: 'id', format: 'uuid', description: 'Purchase ID' })
  @ApiCreatedResponse({ description: 'Stock received — lot created and inventory updated' })
  @ApiResponse({ status: 404, description: 'Purchase or PurchaseItem not found' })
  @ApiResponse({ status: 409, description: 'Lot code already exists' })
  @ApiResponse({ status: 422, description: 'Quantity exceeds remaining or purchase cannot be received' })
  receive(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: ReceivePurchaseDto,
    @CurrentUser('id') userId: string,
  ) {
    return this.purchasesService.receive(id, dto, userId);
  }

  @Patch(':id/cancel')
  @Roles('SUPER_ADMIN', 'ADMIN', 'MANAGER')
  @ApiOperation({
    summary: 'Cancel purchase order',
    description:
      'Cancels a purchase. Only allowed for DRAFT or APPROVED orders. ' +
      'Cannot cancel once any inventory has been received.',
  })
  @ApiParam({ name: 'id', format: 'uuid' })
  @ApiResponse({ status: 409, description: 'Purchase has received items and cannot be cancelled' })
  @ApiResponse({ status: 422, description: 'Purchase status does not allow cancellation' })
  cancel(@Param('id', ParseUUIDPipe) id: string, @CurrentUser('id') userId: string) {
    return this.purchasesService.cancel(id, userId);
  }
}
