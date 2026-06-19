import {
  Controller, Get, Post, Body, Patch, Param, Delete,
  Query, UseGuards, HttpCode, HttpStatus, ParseUUIDPipe,
} from '@nestjs/common';
import {
  ApiTags, ApiOperation, ApiBearerAuth, ApiParam,
  ApiResponse, ApiCreatedResponse, ApiOkResponse,
} from '@nestjs/swagger';
import { CashRegistersService } from './cash-registers.service';
import { CreateCashRegisterDto } from './dto/create-cash-register.dto';
import { UpdateCashRegisterDto } from './dto/update-cash-register.dto';
import { QueryCashRegisterDto } from './dto/query-cash-register.dto';
import { JwtAuthGuard } from '../common/guards/jwt-auth.guard';
import { RolesGuard } from '../common/guards/roles.guard';
import { Roles } from '../common/decorators/roles.decorator';
import { CurrentUser } from '../common/decorators/current-user.decorator';

@ApiTags('Cash Registers')
@ApiBearerAuth('access-token')
@UseGuards(JwtAuthGuard, RolesGuard)
@Controller({ path: 'cash-registers', version: '1' })
export class CashRegistersController {
  constructor(private readonly cashRegistersService: CashRegistersService) {}

  @Get()
  @ApiOperation({
    summary: 'List cash registers',
    description: 'Supports filtering by unitId, status, and search.',
  })
  @ApiOkResponse({ description: 'Paginated list of cash registers' })
  findAll(@Query() query: QueryCashRegisterDto) {
    return this.cashRegistersService.findAll(query);
  }

  @Get('by-unit/:unitId')
  @ApiOperation({ summary: 'Get active cash registers for a unit' })
  @ApiParam({ name: 'unitId', format: 'uuid' })
  findByUnit(@Param('unitId', ParseUUIDPipe) unitId: string) {
    return this.cashRegistersService.findByUnit(unitId);
  }

  @Get(':id')
  @ApiOperation({ summary: 'Get cash register by ID' })
  @ApiParam({ name: 'id', format: 'uuid' })
  findOne(@Param('id', ParseUUIDPipe) id: string) {
    return this.cashRegistersService.findById(id);
  }

  @Post()
  @Roles('SUPER_ADMIN', 'ADMIN')
  @ApiOperation({
    summary: 'Create a cash register',
    description: 'Can only belong to BRANCH or ECOMMERCE units. Warehouses are not allowed.',
  })
  @ApiCreatedResponse({ description: 'Cash register created successfully' })
  @ApiResponse({ status: 404, description: 'Unit not found' })
  @ApiResponse({ status: 409, description: 'Code already exists' })
  @ApiResponse({ status: 422, description: 'Unit is a WAREHOUSE — cash registers not allowed' })
  create(@Body() dto: CreateCashRegisterDto, @CurrentUser('id') userId: string) {
    return this.cashRegistersService.create(dto, userId);
  }

  @Patch(':id')
  @Roles('SUPER_ADMIN', 'ADMIN', 'MANAGER')
  @ApiOperation({ summary: 'Update cash register name or status' })
  @ApiParam({ name: 'id', format: 'uuid' })
  update(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: UpdateCashRegisterDto,
    @CurrentUser('id') userId: string,
  ) {
    return this.cashRegistersService.update(id, dto, userId);
  }

  @Patch(':id/activate')
  @Roles('SUPER_ADMIN', 'ADMIN', 'MANAGER')
  @ApiOperation({ summary: 'Activate a cash register' })
  @ApiParam({ name: 'id', format: 'uuid' })
  activate(
    @Param('id', ParseUUIDPipe) id: string,
    @CurrentUser('id') userId: string,
  ) {
    return this.cashRegistersService.activate(id, userId);
  }

  @Patch(':id/deactivate')
  @Roles('SUPER_ADMIN', 'ADMIN', 'MANAGER')
  @ApiOperation({ summary: 'Deactivate a cash register' })
  @ApiParam({ name: 'id', format: 'uuid' })
  deactivate(
    @Param('id', ParseUUIDPipe) id: string,
    @CurrentUser('id') userId: string,
  ) {
    return this.cashRegistersService.deactivate(id, userId);
  }

  @Delete(':id')
  @Roles('SUPER_ADMIN')
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiOperation({ summary: 'Delete a cash register' })
  @ApiParam({ name: 'id', format: 'uuid' })
  remove(
    @Param('id', ParseUUIDPipe) id: string,
    @CurrentUser('id') userId: string,
  ) {
    return this.cashRegistersService.delete(id, userId);
  }
}
