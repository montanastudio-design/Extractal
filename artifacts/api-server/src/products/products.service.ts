import { Injectable } from '@nestjs/common';
import { ProductsRepository } from './products.repository';
import { CategoriesRepository } from '../categories/categories.repository';
import { EventsService } from '../events/events.service';
import { PrismaService } from '../database/prisma.service';
import { CreateProductDto } from './dto/create-product.dto';
import { UpdateProductDto } from './dto/update-product.dto';
import { QueryProductDto } from './dto/query-product.dto';
import { CreateVariantDto } from './dto/create-variant.dto';
import { UpdateVariantDto } from './dto/update-variant.dto';
import { CreatePriceDto } from './dto/create-price.dto';
import { UpdatePriceDto } from './dto/update-price.dto';
import { CreateImageDto } from './dto/create-image.dto';
import { LoggingService } from '../logging/logging.service';
import {
  NotFoundException,
  ConflictException,
  ValidationException,
} from '../common/exceptions/business.exception';

@Injectable()
export class ProductsService {
  constructor(
    private readonly productsRepository: ProductsRepository,
    private readonly categoriesRepository: CategoriesRepository,
    private readonly eventsService: EventsService,
    private readonly prisma: PrismaService,
    private readonly logger: LoggingService,
  ) {}

  // ─── PRODUCTS ───────────────────────────────────────────────

  async findAll(query: QueryProductDto) {
    return this.productsRepository.findAll(query);
  }

  async findById(id: string) {
    const product = await this.productsRepository.findById(id);
    if (!product) throw new NotFoundException('Product', id);
    return product;
  }

  async create(dto: CreateProductDto, userId?: string) {
    if (dto.categoryId) {
      const cat = await this.categoriesRepository.findById(dto.categoryId);
      if (!cat) throw new NotFoundException('Category', dto.categoryId);
    }

    const existing = await this.productsRepository.findByCode(dto.code);
    if (existing) {
      throw new ConflictException(`Product with code '${dto.code.toUpperCase()}' already exists`);
    }

    const product = await this.productsRepository.create(dto);

    await this.audit('CREATE', 'product', product.id, null, product, userId);
    this.eventsService.publish(
      this.eventsService.createEvent('product.created', 'Product', product.id, {
        code: product.code,
        name: product.name,
        categoryId: product.categoryId,
      }, { userId }),
    );

    this.logger.log(`Product created: ${product.code}`, 'ProductsService');
    return product;
  }

  async update(id: string, dto: UpdateProductDto, userId?: string) {
    const product = await this.findById(id);

    if (dto.categoryId !== undefined && dto.categoryId !== null) {
      const cat = await this.categoriesRepository.findById(dto.categoryId);
      if (!cat) throw new NotFoundException('Category', dto.categoryId);
    }

    const updated = await this.productsRepository.update(id, {
      ...(dto.name !== undefined ? { name: dto.name } : {}),
      ...(dto.description !== undefined ? { description: dto.description } : {}),
      ...(dto.brand !== undefined ? { brand: dto.brand } : {}),
      ...(dto.categoryId !== undefined ? { categoryId: dto.categoryId } : {}),
      ...(dto.isActive !== undefined ? { isActive: dto.isActive } : {}),
      ...(dto.isSellable !== undefined ? { isSellable: dto.isSellable } : {}),
    });

    await this.audit('UPDATE', 'product', id, product, updated, userId);
    this.eventsService.publish(
      this.eventsService.createEvent('product.updated', 'Product', id, { changes: dto }, { userId }),
    );

    this.logger.log(`Product updated: ${product.code}`, 'ProductsService');
    return updated;
  }

  async activate(id: string, userId?: string) {
    return this.update(id, { isActive: true }, userId);
  }

  async deactivate(id: string, userId?: string) {
    return this.update(id, { isActive: false }, userId);
  }

  async delete(id: string, userId?: string) {
    const product = await this.findById(id);
    const variantCount = await this.productsRepository.countVariants(id);
    if (variantCount > 0) {
      throw new ConflictException(
        `Cannot delete product '${product.code}': it has variants. Delete variants first.`,
      );
    }
    await this.productsRepository.delete(id);
    await this.audit('DELETE', 'product', id, product, null, userId);
    this.logger.log(`Product deleted: ${product.code}`, 'ProductsService');
  }

  // ─── VARIANTS ───────────────────────────────────────────────

  async findVariantsByProduct(productId: string) {
    await this.findById(productId);
    return this.productsRepository.findVariantsByProduct(productId);
  }

  async findVariantById(productId: string, variantId: string) {
    const variant = await this.productsRepository.findVariantById(variantId);
    if (!variant || variant.productId !== productId) {
      throw new NotFoundException('ProductVariant', variantId);
    }
    return variant;
  }

  async createVariant(productId: string, dto: CreateVariantDto, userId?: string) {
    await this.findById(productId);

    const existing = await this.productsRepository.findVariantByCode(dto.code);
    if (existing) {
      throw new ConflictException(`Variant with code '${dto.code.toUpperCase()}' already exists`);
    }

    const variant = await this.productsRepository.createVariant(productId, dto);

    await this.audit('CREATE', 'product_variant', variant.id, null, variant, userId);
    this.eventsService.publish(
      this.eventsService.createEvent('variant.created', 'ProductVariant', variant.id, {
        productId,
        code: variant.code,
        name: variant.name,
      }, { userId }),
    );

    this.logger.log(`Variant created: ${variant.code} for product ${productId}`, 'ProductsService');
    return variant;
  }

  async updateVariant(productId: string, variantId: string, dto: UpdateVariantDto, userId?: string) {
    const variant = await this.findVariantById(productId, variantId);

    const updated = await this.productsRepository.updateVariant(variantId, {
      ...(dto.name !== undefined ? { name: dto.name } : {}),
      ...(dto.description !== undefined ? { description: dto.description } : {}),
      ...(dto.barcode !== undefined ? { barcode: dto.barcode } : {}),
      ...(dto.isActive !== undefined ? { isActive: dto.isActive } : {}),
    });

    await this.audit('UPDATE', 'product_variant', variantId, variant, updated, userId);
    this.eventsService.publish(
      this.eventsService.createEvent('variant.updated', 'ProductVariant', variantId, { changes: dto }, { userId }),
    );

    this.logger.log(`Variant updated: ${variant.code}`, 'ProductsService');
    return updated;
  }

  /**
   * Phase 6.7 — Soft-deactivate instead of physical delete.
   *
   * ProductVariants anchor Lots, PurchaseItems, TransferItems, InventoryMovements,
   * and Inventory records. Physical deletion cascades into that history or is blocked
   * by DB-level Restrict constraints. Either way it is the wrong operation.
   *
   * We set isActive = false, which hides the variant from normal product views while
   * preserving every FK reference in the ERP ledger intact.
   */
  async deleteVariant(productId: string, variantId: string, userId?: string) {
    const variant = await this.findVariantById(productId, variantId);

    if (!variant.isActive) {
      throw new ConflictException(`Variant '${variant.code}' is already inactive`);
    }

    const deactivated = await this.productsRepository.updateVariant(variantId, { isActive: false });
    await this.audit('DEACTIVATE', 'product_variant', variantId, variant, deactivated, userId);
    this.logger.log(`Variant deactivated: ${variant.code}`, 'ProductsService');
    return deactivated;
  }

  // ─── PRICES ─────────────────────────────────────────────────

  async findPricesByVariant(productId: string, variantId: string) {
    await this.findVariantById(productId, variantId);
    return this.productsRepository.findPricesByVariant(variantId);
  }

  async createPrice(productId: string, variantId: string, dto: CreatePriceDto, userId?: string) {
    await this.findVariantById(productId, variantId);

    const price = await this.productsRepository.createPrice(variantId, dto);

    await this.audit('CREATE', 'product_price', price.id, null, price, userId);
    this.eventsService.publish(
      this.eventsService.createEvent('price.created', 'ProductPrice', price.id, {
        variantId,
        name: price.name,
        minimumQuantity: price.minimumQuantity,
        price: price.price,
      }, { userId }),
    );

    this.logger.log(`Price created: ${price.name} for variant ${variantId}`, 'ProductsService');
    return price;
  }

  async updatePrice(
    productId: string,
    variantId: string,
    priceId: string,
    dto: UpdatePriceDto,
    userId?: string,
  ) {
    await this.findVariantById(productId, variantId);
    const price = await this.productsRepository.findPriceById(priceId);
    if (!price || price.variantId !== variantId) throw new NotFoundException('ProductPrice', priceId);

    const updated = await this.productsRepository.updatePrice(priceId, {
      ...(dto.name !== undefined ? { name: dto.name } : {}),
      ...(dto.minimumQuantity !== undefined ? { minimumQuantity: dto.minimumQuantity } : {}),
      ...(dto.price !== undefined ? { price: dto.price } : {}),
      ...(dto.isActive !== undefined ? { isActive: dto.isActive } : {}),
    });

    await this.audit('UPDATE', 'product_price', priceId, price, updated, userId);
    this.eventsService.publish(
      this.eventsService.createEvent('price.updated', 'ProductPrice', priceId, { changes: dto }, { userId }),
    );

    this.logger.log(`Price updated: ${price.name}`, 'ProductsService');
    return updated;
  }

  async deletePrice(productId: string, variantId: string, priceId: string, userId?: string) {
    await this.findVariantById(productId, variantId);
    const price = await this.productsRepository.findPriceById(priceId);
    if (!price || price.variantId !== variantId) throw new NotFoundException('ProductPrice', priceId);

    await this.productsRepository.deletePrice(priceId);
    await this.audit('DELETE', 'product_price', priceId, price, null, userId);
    this.logger.log(`Price deleted: ${price.name}`, 'ProductsService');
  }

  // ─── IMAGES ─────────────────────────────────────────────────

  async addImage(dto: CreateImageDto, userId?: string) {
    if (!dto.productId && !dto.variantId) {
      throw new ValidationException({
        productId: 'At least one of productId or variantId must be provided',
        variantId: 'At least one of productId or variantId must be provided',
      });
    }
    if (dto.productId) {
      const product = await this.productsRepository.findById(dto.productId);
      if (!product) throw new NotFoundException('Product', dto.productId);
    }
    if (dto.variantId) {
      const variant = await this.productsRepository.findVariantById(dto.variantId);
      if (!variant) throw new NotFoundException('ProductVariant', dto.variantId);
    }

    const image = await this.productsRepository.createImage(dto);
    await this.audit('CREATE', 'product_image', image.id, null, image, userId);
    this.logger.log(`Image added to ${dto.productId ? 'product' : 'variant'} ${dto.productId ?? dto.variantId}`, 'ProductsService');
    return image;
  }

  async deleteImage(imageId: string, userId?: string) {
    const image = await this.productsRepository.findImageById(imageId);
    if (!image) throw new NotFoundException('ProductImage', imageId);
    await this.productsRepository.deleteImage(imageId);
    await this.audit('DELETE', 'product_image', imageId, image, null, userId);
    this.logger.log(`Image deleted: ${imageId}`, 'ProductsService');
  }

  private async audit(
    action: string,
    resource: string,
    resourceId: string,
    oldData: any,
    newData: any,
    userId?: string,
  ) {
    await this.prisma.auditLog.create({
      data: {
        action,
        resource,
        resourceId,
        oldData: oldData ? JSON.parse(JSON.stringify(oldData)) : undefined,
        newData: newData ? JSON.parse(JSON.stringify(newData)) : undefined,
        userId: userId ?? null,
      },
    });
  }
}
