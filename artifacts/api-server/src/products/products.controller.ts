import {
  Controller, Get, Post, Body, Patch, Param, Delete,
  Query, UseGuards, HttpCode, HttpStatus, ParseUUIDPipe,
} from '@nestjs/common';
import {
  ApiTags, ApiOperation, ApiBearerAuth, ApiParam,
  ApiResponse, ApiCreatedResponse, ApiOkResponse,
} from '@nestjs/swagger';
import { ProductsService } from './products.service';
import { CreateProductDto } from './dto/create-product.dto';
import { UpdateProductDto } from './dto/update-product.dto';
import { QueryProductDto } from './dto/query-product.dto';
import { CreateVariantDto } from './dto/create-variant.dto';
import { UpdateVariantDto } from './dto/update-variant.dto';
import { CreatePriceDto } from './dto/create-price.dto';
import { UpdatePriceDto } from './dto/update-price.dto';
import { CreateImageDto } from './dto/create-image.dto';
import { JwtAuthGuard } from '../common/guards/jwt-auth.guard';
import { RolesGuard } from '../common/guards/roles.guard';
import { Roles } from '../common/decorators/roles.decorator';
import { CurrentUser } from '../common/decorators/current-user.decorator';

@ApiTags('Products')
@ApiBearerAuth('access-token')
@UseGuards(JwtAuthGuard, RolesGuard)
@Controller({ path: 'products', version: '1' })
export class ProductsController {
  constructor(private readonly productsService: ProductsService) {}

  // ─── PRODUCTS ───────────────────────────────────────────────

  @Get()
  @ApiOperation({
    summary: 'List products',
    description: 'Filter by categoryId, isActive, isSellable, brand, or search. Products do NOT contain inventory.',
  })
  @ApiOkResponse({ description: 'Paginated list of products' })
  findAll(@Query() query: QueryProductDto) {
    return this.productsService.findAll(query);
  }

  @Get(':id')
  @ApiOperation({ summary: 'Get product by ID (includes active variants, prices, and images)' })
  @ApiParam({ name: 'id', format: 'uuid' })
  findOne(@Param('id', ParseUUIDPipe) id: string) {
    return this.productsService.findById(id);
  }

  @Post()
  @Roles('SUPER_ADMIN', 'ADMIN', 'MANAGER')
  @ApiOperation({ summary: 'Create a product' })
  @ApiCreatedResponse({ description: 'Product created' })
  @ApiResponse({ status: 409, description: 'Code already exists' })
  create(@Body() dto: CreateProductDto, @CurrentUser('id') userId: string) {
    return this.productsService.create(dto, userId);
  }

  @Patch(':id')
  @Roles('SUPER_ADMIN', 'ADMIN', 'MANAGER')
  @ApiOperation({ summary: 'Update product details' })
  @ApiParam({ name: 'id', format: 'uuid' })
  update(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: UpdateProductDto,
    @CurrentUser('id') userId: string,
  ) {
    return this.productsService.update(id, dto, userId);
  }

  @Patch(':id/activate')
  @Roles('SUPER_ADMIN', 'ADMIN', 'MANAGER')
  @ApiOperation({ summary: 'Activate a product (isActive = true)' })
  @ApiParam({ name: 'id', format: 'uuid' })
  activate(@Param('id', ParseUUIDPipe) id: string, @CurrentUser('id') userId: string) {
    return this.productsService.activate(id, userId);
  }

  @Patch(':id/deactivate')
  @Roles('SUPER_ADMIN', 'ADMIN', 'MANAGER')
  @ApiOperation({ summary: 'Deactivate a product (isActive = false)' })
  @ApiParam({ name: 'id', format: 'uuid' })
  deactivate(@Param('id', ParseUUIDPipe) id: string, @CurrentUser('id') userId: string) {
    return this.productsService.deactivate(id, userId);
  }

  @Delete(':id')
  @Roles('SUPER_ADMIN', 'ADMIN')
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiOperation({ summary: 'Delete a product (must have no variants)' })
  @ApiParam({ name: 'id', format: 'uuid' })
  @ApiResponse({ status: 409, description: 'Product has variants' })
  remove(@Param('id', ParseUUIDPipe) id: string, @CurrentUser('id') userId: string) {
    return this.productsService.delete(id, userId);
  }

  // ─── VARIANTS ───────────────────────────────────────────────

  @Get(':productId/variants')
  @ApiOperation({ summary: 'List all variants for a product (includes prices and images)' })
  @ApiParam({ name: 'productId', format: 'uuid' })
  findVariants(@Param('productId', ParseUUIDPipe) productId: string) {
    return this.productsService.findVariantsByProduct(productId);
  }

  @Get(':productId/variants/:variantId')
  @ApiOperation({ summary: 'Get a single variant with prices and images' })
  @ApiParam({ name: 'productId', format: 'uuid' })
  @ApiParam({ name: 'variantId', format: 'uuid' })
  findVariant(
    @Param('productId', ParseUUIDPipe) productId: string,
    @Param('variantId', ParseUUIDPipe) variantId: string,
  ) {
    return this.productsService.findVariantById(productId, variantId);
  }

  @Post(':productId/variants')
  @Roles('SUPER_ADMIN', 'ADMIN', 'MANAGER')
  @ApiOperation({
    summary: 'Create a variant',
    description: 'Variants represent flavors, sizes, colors, etc. Each has a globally unique code.',
  })
  @ApiParam({ name: 'productId', format: 'uuid' })
  @ApiCreatedResponse({ description: 'Variant created' })
  @ApiResponse({ status: 409, description: 'Variant code already exists' })
  createVariant(
    @Param('productId', ParseUUIDPipe) productId: string,
    @Body() dto: CreateVariantDto,
    @CurrentUser('id') userId: string,
  ) {
    return this.productsService.createVariant(productId, dto, userId);
  }

  @Patch(':productId/variants/:variantId')
  @Roles('SUPER_ADMIN', 'ADMIN', 'MANAGER')
  @ApiOperation({ summary: 'Update a variant' })
  @ApiParam({ name: 'productId', format: 'uuid' })
  @ApiParam({ name: 'variantId', format: 'uuid' })
  updateVariant(
    @Param('productId', ParseUUIDPipe) productId: string,
    @Param('variantId', ParseUUIDPipe) variantId: string,
    @Body() dto: UpdateVariantDto,
    @CurrentUser('id') userId: string,
  ) {
    return this.productsService.updateVariant(productId, variantId, dto, userId);
  }

  @Delete(':productId/variants/:variantId')
  @Roles('SUPER_ADMIN', 'ADMIN')
  @ApiOperation({
    summary: 'Deactivate a variant (soft-delete)',
    description:
      'Sets isActive = false. Variants anchor Lots, PurchaseItems, TransferItems, ' +
      'and InventoryMovements — physical deletion is not permitted. Returns the updated variant.',
  })
  @ApiParam({ name: 'productId', format: 'uuid' })
  @ApiParam({ name: 'variantId', format: 'uuid' })
  @ApiResponse({ status: 200, description: 'Variant deactivated successfully' })
  @ApiResponse({ status: 409, description: 'Variant is already inactive' })
  removeVariant(
    @Param('productId', ParseUUIDPipe) productId: string,
    @Param('variantId', ParseUUIDPipe) variantId: string,
    @CurrentUser('id') userId: string,
  ) {
    return this.productsService.deleteVariant(productId, variantId, userId);
  }

  // ─── PRICES ─────────────────────────────────────────────────

  @Get(':productId/variants/:variantId/prices')
  @ApiOperation({ summary: 'List price tiers for a variant' })
  @ApiParam({ name: 'productId', format: 'uuid' })
  @ApiParam({ name: 'variantId', format: 'uuid' })
  findPrices(
    @Param('productId', ParseUUIDPipe) productId: string,
    @Param('variantId', ParseUUIDPipe) variantId: string,
  ) {
    return this.productsService.findPricesByVariant(productId, variantId);
  }

  @Post(':productId/variants/:variantId/prices')
  @Roles('SUPER_ADMIN', 'ADMIN', 'MANAGER')
  @ApiOperation({
    summary: 'Add a price tier to a variant',
    description: 'Supports multiple tiers: Unit Price (min 1), Dozen Price (min 12), Bulk Price (min 50), etc.',
  })
  @ApiParam({ name: 'productId', format: 'uuid' })
  @ApiParam({ name: 'variantId', format: 'uuid' })
  @ApiCreatedResponse({ description: 'Price created' })
  createPrice(
    @Param('productId', ParseUUIDPipe) productId: string,
    @Param('variantId', ParseUUIDPipe) variantId: string,
    @Body() dto: CreatePriceDto,
    @CurrentUser('id') userId: string,
  ) {
    return this.productsService.createPrice(productId, variantId, dto, userId);
  }

  @Patch(':productId/variants/:variantId/prices/:priceId')
  @Roles('SUPER_ADMIN', 'ADMIN', 'MANAGER')
  @ApiOperation({ summary: 'Update a price tier' })
  @ApiParam({ name: 'productId', format: 'uuid' })
  @ApiParam({ name: 'variantId', format: 'uuid' })
  @ApiParam({ name: 'priceId', format: 'uuid' })
  updatePrice(
    @Param('productId', ParseUUIDPipe) productId: string,
    @Param('variantId', ParseUUIDPipe) variantId: string,
    @Param('priceId', ParseUUIDPipe) priceId: string,
    @Body() dto: UpdatePriceDto,
    @CurrentUser('id') userId: string,
  ) {
    return this.productsService.updatePrice(productId, variantId, priceId, dto, userId);
  }

  @Delete(':productId/variants/:variantId/prices/:priceId')
  @Roles('SUPER_ADMIN', 'ADMIN')
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiOperation({ summary: 'Delete a price tier' })
  @ApiParam({ name: 'productId', format: 'uuid' })
  @ApiParam({ name: 'variantId', format: 'uuid' })
  @ApiParam({ name: 'priceId', format: 'uuid' })
  removePrice(
    @Param('productId', ParseUUIDPipe) productId: string,
    @Param('variantId', ParseUUIDPipe) variantId: string,
    @Param('priceId', ParseUUIDPipe) priceId: string,
    @CurrentUser('id') userId: string,
  ) {
    return this.productsService.deletePrice(productId, variantId, priceId, userId);
  }

  // ─── IMAGES ─────────────────────────────────────────────────

  @Post('images')
  @Roles('SUPER_ADMIN', 'ADMIN', 'MANAGER')
  @ApiOperation({
    summary: 'Add an image to a product or variant',
    description: 'Provide productId OR variantId (or both). Requires at least one.',
  })
  @ApiCreatedResponse({ description: 'Image added' })
  @ApiResponse({ status: 422, description: 'Neither productId nor variantId provided' })
  addImage(@Body() dto: CreateImageDto, @CurrentUser('id') userId: string) {
    return this.productsService.addImage(dto, userId);
  }

  @Delete('images/:imageId')
  @Roles('SUPER_ADMIN', 'ADMIN', 'MANAGER')
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiOperation({ summary: 'Delete an image' })
  @ApiParam({ name: 'imageId', format: 'uuid' })
  removeImage(
    @Param('imageId', ParseUUIDPipe) imageId: string,
    @CurrentUser('id') userId: string,
  ) {
    return this.productsService.deleteImage(imageId, userId);
  }
}
