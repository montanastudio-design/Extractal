import {
  Controller, Get, Post, Body, Param,
  Query, UseGuards, ParseUUIDPipe,
} from '@nestjs/common';
import {
  ApiTags, ApiOperation, ApiBearerAuth, ApiParam,
  ApiCreatedResponse, ApiOkResponse, ApiResponse,
} from '@nestjs/swagger';
import { LotsService } from './lots.service';
import { ReceiveLotDto } from './dto/receive-lot.dto';
import { QueryLotDto } from './dto/query-lot.dto';
import { JwtAuthGuard } from '../common/guards/jwt-auth.guard';
import { RolesGuard } from '../common/guards/roles.guard';
import { Roles } from '../common/decorators/roles.decorator';
import { CurrentUser } from '../common/decorators/current-user.decorator';

@ApiTags('Lots')
@ApiBearerAuth('access-token')
@UseGuards(JwtAuthGuard, RolesGuard)
@Controller({ path: 'lots', version: '1' })
export class LotsController {
  constructor(private readonly lotsService: LotsService) {}

  @Get()
  @ApiOperation({
    summary: 'List lots',
    description: 'Filter by variantId, hasStock, or search by lot code / supplier reference.',
  })
  @ApiOkResponse({ description: 'Paginated list of lots' })
  findAll(@Query() query: QueryLotDto) {
    return this.lotsService.findAll(query);
  }

  @Get('by-variant/:variantId')
  @ApiOperation({ summary: 'Get all lots for a variant (FIFO order)' })
  @ApiParam({ name: 'variantId', format: 'uuid' })
  findByVariant(@Param('variantId', ParseUUIDPipe) variantId: string) {
    return this.lotsService.findByVariant(variantId);
  }

  @Get(':id')
  @ApiOperation({ summary: 'Get lot by ID (includes movements)' })
  @ApiParam({ name: 'id', format: 'uuid' })
  findOne(@Param('id', ParseUUIDPipe) id: string) {
    return this.lotsService.findById(id);
  }

  @Post('receive')
  @Roles('SUPER_ADMIN', 'ADMIN', 'MANAGER')
  @ApiOperation({
    summary: 'Receive inventory',
    description:
      'Creates a Lot with its acquisition cost, records a RECEIPT movement, and updates the stock snapshot for the variant × location. ' +
      'This is the ONLY way new inventory enters the system. Lots are immutable once created.',
  })
  @ApiCreatedResponse({ description: 'Lot created and inventory updated' })
  @ApiResponse({ status: 404, description: 'Variant or Location not found' })
  @ApiResponse({ status: 409, description: 'Lot code already exists' })
  receive(@Body() dto: ReceiveLotDto, @CurrentUser('id') userId: string) {
    return this.lotsService.receive(dto, userId);
  }
}
