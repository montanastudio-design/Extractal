import {
  Controller, Get, Post, Patch, Body, Param,
  Query, UseGuards, ParseUUIDPipe,
} from '@nestjs/common';
import {
  ApiTags, ApiOperation, ApiBearerAuth, ApiParam,
  ApiCreatedResponse, ApiOkResponse, ApiResponse,
} from '@nestjs/swagger';
import { TransfersService } from './transfers.service';
import { CreateTransferDto } from './dto/create-transfer.dto';
import { QueryTransferDto } from './dto/query-transfer.dto';
import { JwtAuthGuard } from '../common/guards/jwt-auth.guard';
import { RolesGuard } from '../common/guards/roles.guard';
import { Roles } from '../common/decorators/roles.decorator';
import { CurrentUser } from '../common/decorators/current-user.decorator';

@ApiTags('Transfers')
@ApiBearerAuth('access-token')
@UseGuards(JwtAuthGuard, RolesGuard)
@Controller({ path: 'transfers', version: '1' })
export class TransfersController {
  constructor(private readonly transfersService: TransfersService) {}

  @Get()
  @ApiOperation({
    summary: 'List transfers',
    description: 'Filter by sourceLocationId, destinationLocationId, or status.',
  })
  @ApiOkResponse({ description: 'Paginated transfer list' })
  findAll(@Query() query: QueryTransferDto) {
    return this.transfersService.findAll(query);
  }

  @Get(':id')
  @ApiOperation({ summary: 'Get transfer by ID (with all items)' })
  @ApiParam({ name: 'id', format: 'uuid' })
  findOne(@Param('id', ParseUUIDPipe) id: string) {
    return this.transfersService.findById(id);
  }

  @Post()
  @Roles('SUPER_ADMIN', 'ADMIN', 'MANAGER')
  @ApiOperation({
    summary: 'Create transfer',
    description:
      'Creates a transfer in DRAFT status. Stock is NOT moved yet. ' +
      'Source and destination locations must differ.',
  })
  @ApiCreatedResponse({ description: 'Transfer created in DRAFT status' })
  @ApiResponse({ status: 404, description: 'Location or Variant not found' })
  @ApiResponse({ status: 422, description: 'Same source and destination, or validation error' })
  create(@Body() dto: CreateTransferDto, @CurrentUser('id') userId: string) {
    return this.transfersService.create(dto, userId);
  }

  @Patch(':id/approve')
  @Roles('SUPER_ADMIN', 'ADMIN', 'MANAGER')
  @ApiOperation({
    summary: 'Approve transfer',
    description: 'Transitions DRAFT → APPROVED. Only approved transfers can be shipped.',
  })
  @ApiParam({ name: 'id', format: 'uuid' })
  @ApiResponse({ status: 422, description: 'Transfer is not in DRAFT status' })
  approve(@Param('id', ParseUUIDPipe) id: string, @CurrentUser('id') userId: string) {
    return this.transfersService.approve(id, userId);
  }

  @Post(':id/ship')
  @Roles('SUPER_ADMIN', 'ADMIN', 'MANAGER')
  @ApiOperation({
    summary: 'Ship transfer',
    description:
      'Transitions APPROVED → IN_TRANSIT. ' +
      'Validates stock at source location, then consumes inventory using FIFO lots. ' +
      'Creates one TRANSFER_OUT movement per lot consumed per item. ' +
      'Reduces source inventory snapshot for each item.',
  })
  @ApiParam({ name: 'id', format: 'uuid' })
  @ApiResponse({ status: 422, description: 'Transfer not APPROVED or insufficient source stock' })
  ship(@Param('id', ParseUUIDPipe) id: string, @CurrentUser('id') userId: string) {
    return this.transfersService.ship(id, userId);
  }

  @Post(':id/receive')
  @Roles('SUPER_ADMIN', 'ADMIN', 'MANAGER')
  @ApiOperation({
    summary: 'Receive transfer at destination',
    description:
      'Transitions IN_TRANSIT → RECEIVED. ' +
      'Creates TRANSFER_IN movements and increases destination inventory snapshots. ' +
      'No new lots are created — lots already exist from the original purchase.',
  })
  @ApiParam({ name: 'id', format: 'uuid' })
  @ApiResponse({ status: 422, description: 'Transfer is not IN_TRANSIT' })
  receive(@Param('id', ParseUUIDPipe) id: string, @CurrentUser('id') userId: string) {
    return this.transfersService.receive(id, userId);
  }

  @Patch(':id/cancel')
  @Roles('SUPER_ADMIN', 'ADMIN', 'MANAGER')
  @ApiOperation({
    summary: 'Cancel transfer',
    description:
      'Cancels a transfer. Only DRAFT or APPROVED transfers can be cancelled (before shipment). ' +
      'Cannot cancel IN_TRANSIT or RECEIVED transfers.',
  })
  @ApiParam({ name: 'id', format: 'uuid' })
  @ApiResponse({ status: 422, description: 'Transfer has already been shipped or received' })
  cancel(@Param('id', ParseUUIDPipe) id: string, @CurrentUser('id') userId: string) {
    return this.transfersService.cancel(id, userId);
  }
}
