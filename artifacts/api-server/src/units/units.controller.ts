import {
  Controller, Get, Post, Body, Patch, Param, Delete,
  Query, UseGuards, HttpCode, HttpStatus, ParseUUIDPipe,
} from '@nestjs/common';
import {
  ApiTags, ApiOperation, ApiBearerAuth, ApiQuery,
  ApiParam, ApiResponse, ApiOkResponse, ApiCreatedResponse,
} from '@nestjs/swagger';
import { UnitType } from '@prisma/client';
import { UnitsService } from './units.service';
import { CreateUnitDto } from './dto/create-unit.dto';
import { UpdateUnitDto } from './dto/update-unit.dto';
import { QueryUnitDto } from './dto/query-unit.dto';
import { JwtAuthGuard } from '../common/guards/jwt-auth.guard';
import { RolesGuard } from '../common/guards/roles.guard';
import { Roles } from '../common/decorators/roles.decorator';
import { CurrentUser } from '../common/decorators/current-user.decorator';

@ApiTags('Units')
@ApiBearerAuth('access-token')
@UseGuards(JwtAuthGuard, RolesGuard)
@Controller({ path: 'units', version: '1' })
export class UnitsController {
  constructor(private readonly unitsService: UnitsService) {}

  @Get()
  @ApiOperation({
    summary: 'List all units',
    description: 'Returns all business units (branches, warehouses, ecommerce channels) with pagination and filtering.',
  })
  @ApiOkResponse({ description: 'Paginated list of units' })
  findAll(@Query() query: QueryUnitDto) {
    return this.unitsService.findAll(query);
  }

  @Get('by-type/:type')
  @ApiOperation({ summary: 'Get active units by type' })
  @ApiParam({ name: 'type', enum: UnitType })
  findByType(@Param('type') type: UnitType) {
    return this.unitsService.findByType(type);
  }

  @Get(':id')
  @ApiOperation({ summary: 'Get unit by ID' })
  @ApiParam({ name: 'id', format: 'uuid' })
  findOne(@Param('id', ParseUUIDPipe) id: string) {
    return this.unitsService.findById(id);
  }

  @Post()
  @Roles('SUPER_ADMIN', 'ADMIN')
  @ApiOperation({
    summary: 'Create a new unit',
    description: 'Creates a Branch, Warehouse, or Ecommerce channel. Codes must be unique.',
  })
  @ApiCreatedResponse({ description: 'Unit created successfully' })
  @ApiResponse({ status: 409, description: 'Code already exists' })
  create(@Body() dto: CreateUnitDto, @CurrentUser('id') userId: string) {
    return this.unitsService.create(dto, userId);
  }

  @Patch(':id')
  @Roles('SUPER_ADMIN', 'ADMIN')
  @ApiOperation({ summary: 'Update unit name, description or status' })
  @ApiParam({ name: 'id', format: 'uuid' })
  update(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: UpdateUnitDto,
    @CurrentUser('id') userId: string,
  ) {
    return this.unitsService.update(id, dto, userId);
  }

  @Patch(':id/activate')
  @Roles('SUPER_ADMIN', 'ADMIN')
  @ApiOperation({ summary: 'Activate a unit' })
  @ApiParam({ name: 'id', format: 'uuid' })
  activate(
    @Param('id', ParseUUIDPipe) id: string,
    @CurrentUser('id') userId: string,
  ) {
    return this.unitsService.activate(id, userId);
  }

  @Patch(':id/deactivate')
  @Roles('SUPER_ADMIN', 'ADMIN')
  @ApiOperation({ summary: 'Deactivate a unit' })
  @ApiParam({ name: 'id', format: 'uuid' })
  deactivate(
    @Param('id', ParseUUIDPipe) id: string,
    @CurrentUser('id') userId: string,
  ) {
    return this.unitsService.deactivate(id, userId);
  }

  @Delete(':id')
  @Roles('SUPER_ADMIN')
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiOperation({
    summary: 'Delete a unit',
    description: 'Cannot delete a unit that still has locations or cash registers.',
  })
  @ApiParam({ name: 'id', format: 'uuid' })
  @ApiResponse({ status: 409, description: 'Unit has children and cannot be deleted' })
  remove(
    @Param('id', ParseUUIDPipe) id: string,
    @CurrentUser('id') userId: string,
  ) {
    return this.unitsService.delete(id, userId);
  }
}
