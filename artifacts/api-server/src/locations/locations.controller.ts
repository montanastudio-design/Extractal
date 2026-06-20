import {
  Controller, Get, Post, Body, Patch, Param, Delete,
  Query, UseGuards, HttpCode, HttpStatus, ParseUUIDPipe,
} from '@nestjs/common';
import {
  ApiTags, ApiOperation, ApiBearerAuth, ApiParam,
  ApiResponse, ApiCreatedResponse, ApiOkResponse,
} from '@nestjs/swagger';
import { LocationsService } from './locations.service';
import { CreateLocationDto } from './dto/create-location.dto';
import { UpdateLocationDto } from './dto/update-location.dto';
import { QueryLocationDto } from './dto/query-location.dto';
import { JwtAuthGuard } from '../common/guards/jwt-auth.guard';
import { RolesGuard } from '../common/guards/roles.guard';
import { Roles } from '../common/decorators/roles.decorator';
import { CurrentUser } from '../common/decorators/current-user.decorator';

@ApiTags('Locations')
@ApiBearerAuth('access-token')
@UseGuards(JwtAuthGuard, RolesGuard)
@Controller({ path: 'locations', version: '1' })
export class LocationsController {
  constructor(private readonly locationsService: LocationsService) {}

  @Get()
  @ApiOperation({
    summary: 'List locations',
    description: 'Supports filtering by unitId, parentLocationId, rootOnly, and search. Locations form a hierarchy.',
  })
  @ApiOkResponse({ description: 'Paginated list of locations' })
  findAll(@Query() query: QueryLocationDto) {
    return this.locationsService.findAll(query);
  }

  @Get(':id')
  @ApiOperation({ summary: 'Get location by ID (includes children and parent)' })
  @ApiParam({ name: 'id', format: 'uuid' })
  findOne(@Param('id', ParseUUIDPipe) id: string) {
    return this.locationsService.findById(id);
  }

  @Post()
  @Roles('SUPER_ADMIN', 'ADMIN', 'MANAGER')
  @ApiOperation({
    summary: 'Create a location',
    description: 'Locations belong to a unit. Code is unique within the unit. Set parentLocationId for hierarchy.',
  })
  @ApiCreatedResponse({ description: 'Location created successfully' })
  @ApiResponse({ status: 404, description: 'Unit or parent location not found' })
  @ApiResponse({ status: 409, description: 'Code already exists in this unit' })
  @ApiResponse({ status: 422, description: 'Circular hierarchy or invalid parent' })
  create(@Body() dto: CreateLocationDto, @CurrentUser('id') userId: string) {
    return this.locationsService.create(dto, userId);
  }

  @Patch(':id')
  @Roles('SUPER_ADMIN', 'ADMIN', 'MANAGER')
  @ApiOperation({ summary: 'Update location name, description, or parent' })
  @ApiParam({ name: 'id', format: 'uuid' })
  @ApiResponse({ status: 422, description: 'Circular hierarchy detected' })
  update(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: UpdateLocationDto,
    @CurrentUser('id') userId: string,
  ) {
    return this.locationsService.update(id, dto, userId);
  }

  @Delete(':id')
  @Roles('SUPER_ADMIN', 'ADMIN')
  @ApiOperation({
    summary: 'Deactivate a location (soft-delete)',
    description:
      'Sets isActive = false. Locations anchor Inventory, InventoryMovement, and Transfer ' +
      'records — physical deletion is not permitted. Active child locations must be ' +
      'deactivated first. Returns the updated location object.',
  })
  @ApiParam({ name: 'id', format: 'uuid' })
  @ApiResponse({ status: 200, description: 'Location deactivated successfully' })
  @ApiResponse({ status: 409, description: 'Location has active children, or is already inactive' })
  remove(
    @Param('id', ParseUUIDPipe) id: string,
    @CurrentUser('id') userId: string,
  ) {
    return this.locationsService.delete(id, userId);
  }
}
