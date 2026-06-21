import {
  Controller,
  Get,
  Post,
  Delete,
  Body,
  Param,
  Query,
  UseGuards,
  ParseUUIDPipe,
  HttpCode,
  HttpStatus,
} from '@nestjs/common';
import {
  ApiTags,
  ApiOperation,
  ApiBearerAuth,
  ApiParam,
  ApiOkResponse,
  ApiCreatedResponse,
  ApiResponse,
  ApiUnauthorizedResponse,
  ApiForbiddenResponse,
} from '@nestjs/swagger';
import { SalesService } from './sales.service';
import { CreateSaleDto } from './dto/create-sale.dto';
import { QuerySaleDto } from './dto/query-sale.dto';
import { AddSaleItemDto } from './dto/add-sale-item.dto';
import { JwtAuthGuard } from '../common/guards/jwt-auth.guard';
import { RolesGuard } from '../common/guards/roles.guard';
import { Roles } from '../common/decorators/roles.decorator';
import { CurrentUser } from '../common/decorators/current-user.decorator';

@ApiTags('Sales')
@ApiBearerAuth('access-token')
@UseGuards(JwtAuthGuard, RolesGuard)
@Controller({ path: 'sales', version: '1' })
export class SalesController {
  constructor(private readonly service: SalesService) {}

  // ─── QUERIES ────────────────────────────────────────────────

  @Get()
  @ApiOperation({
    summary: 'List sales',
    description:
      'Returns paginated sales. Filter by unitId, posSessionId, customerId, or status. ' +
      'All authenticated users may read sales.',
  })
  @ApiOkResponse({ description: 'Paginated sale list with items and payments' })
  @ApiUnauthorizedResponse({ description: 'JWT token missing or invalid' })
  findAll(@Query() query: QuerySaleDto) {
    return this.service.findAll(query);
  }

  @Get(':id')
  @ApiOperation({
    summary: 'Get sale by ID',
    description:
      'Returns a single sale with full detail: items, lot rows, payments, customer, ' +
      'cash register, and POS session.',
  })
  @ApiParam({ name: 'id', format: 'uuid', description: 'Sale ID' })
  @ApiOkResponse({ description: 'Sale with full detail' })
  @ApiUnauthorizedResponse({ description: 'JWT token missing or invalid' })
  @ApiResponse({ status: 404, description: 'Sale not found' })
  findOne(@Param('id', ParseUUIDPipe) id: string) {
    return this.service.findById(id);
  }

  // ─── CREATE DRAFT ────────────────────────────────────────────

  @Post()
  @Roles('SUPER_ADMIN', 'ADMIN', 'MANAGER')
  @ApiOperation({
    summary: 'Create sale draft',
    description:
      'Creates a new sale in DRAFT status with zero totals. ' +
      'The authenticated user is recorded as the cashier / sales representative. ' +
      'Add items via POST /sales/:id/items, then confirm via POST /sales/:id/confirm.',
  })
  @ApiCreatedResponse({ description: 'Sale created in DRAFT status' })
  @ApiUnauthorizedResponse({ description: 'JWT token missing or invalid' })
  @ApiForbiddenResponse({ description: 'Insufficient role — ADMIN or above required' })
  @ApiResponse({ status: 404, description: 'Unit, Location, Customer, CashRegister, or PosSession not found' })
  @ApiResponse({ status: 422, description: 'Customer inactive, POS session not OPEN, or other validation error' })
  create(
    @Body() dto: CreateSaleDto,
    @CurrentUser('id') userId: string,
  ) {
    return this.service.createDraftSale(
      {
        unitId:           dto.unitId,
        sourceLocationId: dto.sourceLocationId,
        cashRegisterId:   dto.cashRegisterId,
        posSessionId:     dto.posSessionId,
        customerId:       dto.customerId,
        saleDate:         dto.saleDate ? new Date(dto.saleDate) : undefined,
        notes:            dto.notes,
        userId,
      },
      userId,
    );
  }

  // ─── ITEM MANAGEMENT ─────────────────────────────────────────

  @Post(':id/items')
  @Roles('SUPER_ADMIN', 'ADMIN', 'MANAGER')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({
    summary: 'Add item to DRAFT sale',
    description:
      'Adds a product variant line to a sale in DRAFT status. ' +
      'Sale totals are recalculated atomically after each add. ' +
      'Returns the updated sale.',
  })
  @ApiParam({ name: 'id', format: 'uuid', description: 'Sale ID' })
  @ApiOkResponse({ description: 'Updated sale with recalculated totals' })
  @ApiUnauthorizedResponse({ description: 'JWT token missing or invalid' })
  @ApiForbiddenResponse({ description: 'Insufficient role — ADMIN or above required' })
  @ApiResponse({ status: 404, description: 'Sale or ProductVariant not found' })
  @ApiResponse({ status: 422, description: 'Sale is not in DRAFT status, variant inactive, or invalid quantity' })
  addItem(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: AddSaleItemDto,
    @CurrentUser('id') userId: string,
  ) {
    return this.service.addItemToDraft(id, dto, userId);
  }

  @Delete(':id/items/:itemId')
  @Roles('SUPER_ADMIN', 'ADMIN', 'MANAGER')
  @ApiOperation({
    summary: 'Remove item from DRAFT sale',
    description:
      'Removes a SaleItem from a sale in DRAFT status. ' +
      'Sale totals are recalculated atomically after removal. ' +
      'Returns the updated sale.',
  })
  @ApiParam({ name: 'id',     format: 'uuid', description: 'Sale ID' })
  @ApiParam({ name: 'itemId', format: 'uuid', description: 'SaleItem ID' })
  @ApiOkResponse({ description: 'Updated sale with recalculated totals' })
  @ApiUnauthorizedResponse({ description: 'JWT token missing or invalid' })
  @ApiForbiddenResponse({ description: 'Insufficient role — ADMIN or above required' })
  @ApiResponse({ status: 404, description: 'Sale or SaleItem not found' })
  @ApiResponse({ status: 422, description: 'Sale is not in DRAFT status or item does not belong to this sale' })
  removeItem(
    @Param('id',     ParseUUIDPipe) id:     string,
    @Param('itemId', ParseUUIDPipe) itemId: string,
    @CurrentUser('id') userId: string,
  ) {
    return this.service.removeItemFromDraft(id, itemId, userId);
  }

  // ─── STATE TRANSITIONS ───────────────────────────────────────

  @Post(':id/confirm')
  @Roles('SUPER_ADMIN', 'ADMIN', 'MANAGER')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({
    summary: 'Confirm sale — DRAFT → CONFIRMED',
    description:
      'Atomically validates stock availability, consumes inventory using FIFO lot allocation, ' +
      'creates SaleItemLot audit rows and SALE inventory movements, and advances the sale to CONFIRMED. ' +
      'The entire operation runs inside a single database transaction with row-level locking.',
  })
  @ApiParam({ name: 'id', format: 'uuid', description: 'Sale ID' })
  @ApiOkResponse({ description: 'Sale advanced to CONFIRMED status' })
  @ApiUnauthorizedResponse({ description: 'JWT token missing or invalid' })
  @ApiForbiddenResponse({ description: 'Insufficient role — ADMIN or above required' })
  @ApiResponse({ status: 404, description: 'Sale not found' })
  @ApiResponse({ status: 422, description: 'Sale is not DRAFT, has no items, or insufficient stock for one or more variants' })
  confirm(
    @Param('id', ParseUUIDPipe) id: string,
    @CurrentUser('id') userId: string,
  ) {
    return this.service.confirmSale(id, userId);
  }

  @Post(':id/complete')
  @Roles('SUPER_ADMIN', 'ADMIN', 'MANAGER')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({
    summary: 'Complete sale — CONFIRMED → COMPLETED',
    description:
      'Advances a CONFIRMED sale to COMPLETED once payment is fully settled. ' +
      'The sum of all COMPLETED payment records must be >= the sale total amount.',
  })
  @ApiParam({ name: 'id', format: 'uuid', description: 'Sale ID' })
  @ApiOkResponse({ description: 'Sale advanced to COMPLETED status' })
  @ApiUnauthorizedResponse({ description: 'JWT token missing or invalid' })
  @ApiForbiddenResponse({ description: 'Insufficient role — ADMIN or above required' })
  @ApiResponse({ status: 404, description: 'Sale not found' })
  @ApiResponse({ status: 422, description: 'Sale is not CONFIRMED, or COMPLETED payments do not cover the sale total' })
  complete(
    @Param('id', ParseUUIDPipe) id: string,
    @CurrentUser('id') userId: string,
  ) {
    return this.service.completeSale(id, userId);
  }

  @Post(':id/cancel')
  @Roles('SUPER_ADMIN', 'ADMIN', 'MANAGER')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({
    summary: 'Cancel sale — DRAFT | CONFIRMED → CANCELLED',
    description:
      'Cancels a sale in DRAFT or CONFIRMED status. ' +
      'For CONFIRMED sales: atomically reverses all FIFO lot consumption, restores ' +
      'remainingQuantity on each lot, creates reversal SaleItemLot rows (isReversal=true), ' +
      'and records RETURN inventory movements. ' +
      'COMPLETED sales cannot be cancelled.',
  })
  @ApiParam({ name: 'id', format: 'uuid', description: 'Sale ID' })
  @ApiOkResponse({ description: 'Sale advanced to CANCELLED status' })
  @ApiUnauthorizedResponse({ description: 'JWT token missing or invalid' })
  @ApiForbiddenResponse({ description: 'Insufficient role — ADMIN or above required' })
  @ApiResponse({ status: 404, description: 'Sale not found' })
  @ApiResponse({ status: 422, description: 'Sale status does not permit cancellation (e.g. already COMPLETED)' })
  cancel(
    @Param('id', ParseUUIDPipe) id: string,
    @CurrentUser('id') userId: string,
  ) {
    return this.service.cancelSale(id, userId);
  }
}
