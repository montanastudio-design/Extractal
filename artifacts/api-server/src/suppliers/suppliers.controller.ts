import {
  Controller, Get, Post, Patch, Body, Param,
  Query, UseGuards, ParseUUIDPipe,
} from '@nestjs/common';
import {
  ApiTags, ApiOperation, ApiBearerAuth, ApiParam,
  ApiCreatedResponse, ApiOkResponse, ApiResponse,
} from '@nestjs/swagger';
import { SuppliersService } from './suppliers.service';
import { CreateSupplierDto } from './dto/create-supplier.dto';
import { UpdateSupplierDto } from './dto/update-supplier.dto';
import { QuerySupplierDto } from './dto/query-supplier.dto';
import { JwtAuthGuard } from '../common/guards/jwt-auth.guard';
import { RolesGuard } from '../common/guards/roles.guard';
import { Roles } from '../common/decorators/roles.decorator';
import { CurrentUser } from '../common/decorators/current-user.decorator';

@ApiTags('Suppliers')
@ApiBearerAuth('access-token')
@UseGuards(JwtAuthGuard, RolesGuard)
@Controller({ path: 'suppliers', version: '1' })
export class SuppliersController {
  constructor(private readonly suppliersService: SuppliersService) {}

  @Get()
  @ApiOperation({ summary: 'List suppliers', description: 'Filterable by isActive and searchable by name/code/businessName.' })
  @ApiOkResponse({ description: 'Paginated supplier list' })
  findAll(@Query() query: QuerySupplierDto) {
    return this.suppliersService.findAll(query);
  }

  @Get(':id')
  @ApiOperation({ summary: 'Get supplier by ID' })
  @ApiParam({ name: 'id', format: 'uuid' })
  findOne(@Param('id', ParseUUIDPipe) id: string) {
    return this.suppliersService.findById(id);
  }

  @Post()
  @Roles('SUPER_ADMIN', 'ADMIN', 'MANAGER')
  @ApiOperation({ summary: 'Create supplier' })
  @ApiCreatedResponse({ description: 'Supplier created' })
  @ApiResponse({ status: 409, description: 'Supplier code already exists' })
  create(@Body() dto: CreateSupplierDto, @CurrentUser('id') userId: string) {
    return this.suppliersService.create(dto, userId);
  }

  @Patch(':id')
  @Roles('SUPER_ADMIN', 'ADMIN', 'MANAGER')
  @ApiOperation({ summary: 'Update supplier' })
  @ApiParam({ name: 'id', format: 'uuid' })
  @ApiResponse({ status: 404, description: 'Supplier not found' })
  update(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: UpdateSupplierDto,
    @CurrentUser('id') userId: string,
  ) {
    return this.suppliersService.update(id, dto, userId);
  }

  @Patch(':id/activate')
  @Roles('SUPER_ADMIN', 'ADMIN')
  @ApiOperation({ summary: 'Activate supplier' })
  @ApiParam({ name: 'id', format: 'uuid' })
  activate(@Param('id', ParseUUIDPipe) id: string, @CurrentUser('id') userId: string) {
    return this.suppliersService.activate(id, userId);
  }

  @Patch(':id/deactivate')
  @Roles('SUPER_ADMIN', 'ADMIN')
  @ApiOperation({ summary: 'Deactivate supplier (soft delete)' })
  @ApiParam({ name: 'id', format: 'uuid' })
  deactivate(@Param('id', ParseUUIDPipe) id: string, @CurrentUser('id') userId: string) {
    return this.suppliersService.deactivate(id, userId);
  }
}
