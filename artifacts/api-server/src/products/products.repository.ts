import { Injectable } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { PrismaService } from '../database/prisma.service';
import { CreateProductDto } from './dto/create-product.dto';
import { QueryProductDto } from './dto/query-product.dto';
import { CreateVariantDto } from './dto/create-variant.dto';
import { CreatePriceDto } from './dto/create-price.dto';
import { CreateImageDto } from './dto/create-image.dto';

const productInclude = {
  category: { select: { id: true, code: true, name: true } },
  _count: { select: { variants: true, images: true } },
};

const variantInclude = {
  product: { select: { id: true, code: true, name: true } },
  _count: { select: { prices: true, images: true } },
};

@Injectable()
export class ProductsRepository {
  constructor(private readonly prisma: PrismaService) {}

  // ─── PRODUCTS ───────────────────────────────────────────────

  async findAll(query: QueryProductDto) {
    const { categoryId, isActive, isSellable, search, brand, page = 1, limit = 20 } = query;
    const skip = (page - 1) * limit;

    const where: Prisma.ProductWhereInput = {
      ...(categoryId ? { categoryId } : {}),
      ...(isActive !== undefined ? { isActive } : {}),
      ...(isSellable !== undefined ? { isSellable } : {}),
      ...(brand ? { brand: { contains: brand, mode: 'insensitive' } } : {}),
      ...(search
        ? {
            OR: [
              { name: { contains: search, mode: 'insensitive' } },
              { code: { contains: search, mode: 'insensitive' } },
              { brand: { contains: search, mode: 'insensitive' } },
            ],
          }
        : {}),
    };

    const [data, total] = await Promise.all([
      this.prisma.product.findMany({
        where,
        skip,
        take: limit,
        orderBy: { createdAt: 'desc' },
        include: productInclude,
      }),
      this.prisma.product.count({ where }),
    ]);

    return { data, total, page, limit };
  }

  async findById(id: string) {
    return this.prisma.product.findUnique({
      where: { id },
      include: {
        category: { select: { id: true, code: true, name: true } },
        variants: {
          where: { isActive: true },
          orderBy: { code: 'asc' },
          include: {
            prices: { where: { isActive: true }, orderBy: { minimumQuantity: 'asc' } },
            images: { orderBy: { sortOrder: 'asc' } },
          },
        },
        images: { orderBy: { sortOrder: 'asc' } },
        _count: { select: { variants: true, images: true } },
      },
    });
  }

  async findByCode(code: string) {
    return this.prisma.product.findUnique({ where: { code: code.toUpperCase() } });
  }

  async create(dto: CreateProductDto) {
    return this.prisma.product.create({
      data: {
        code: dto.code.toUpperCase(),
        name: dto.name,
        description: dto.description,
        brand: dto.brand,
        categoryId: dto.categoryId ?? null,
        isActive: dto.isActive ?? true,
        isSellable: dto.isSellable ?? true,
      },
      include: productInclude,
    });
  }

  async update(
    id: string,
    data: Partial<{
      name: string;
      description: string;
      brand: string;
      categoryId: string | null;
      isActive: boolean;
      isSellable: boolean;
    }>,
  ) {
    return this.prisma.product.update({ where: { id }, data, include: productInclude });
  }

  async delete(id: string) {
    return this.prisma.product.delete({ where: { id } });
  }

  // ─── VARIANTS ───────────────────────────────────────────────

  async findVariantsByProduct(productId: string) {
    return this.prisma.productVariant.findMany({
      where: { productId, isActive: true },
      orderBy: { code: 'asc' },
      include: {
        ...variantInclude,
        prices: { orderBy: { minimumQuantity: 'asc' } },
        images: { orderBy: { sortOrder: 'asc' } },
      },
    });
  }

  async findVariantById(id: string) {
    return this.prisma.productVariant.findUnique({
      where: { id },
      include: {
        ...variantInclude,
        prices: { orderBy: { minimumQuantity: 'asc' } },
        images: { orderBy: { sortOrder: 'asc' } },
      },
    });
  }

  async findVariantByCode(code: string) {
    return this.prisma.productVariant.findUnique({ where: { code: code.toUpperCase() } });
  }

  async createVariant(productId: string, dto: CreateVariantDto) {
    return this.prisma.productVariant.create({
      data: {
        productId,
        code: dto.code.toUpperCase(),
        name: dto.name,
        description: dto.description,
        barcode: dto.barcode,
        isActive: dto.isActive ?? true,
      },
      include: variantInclude,
    });
  }

  async updateVariant(
    id: string,
    data: Partial<{ name: string; description: string; barcode: string; isActive: boolean }>,
  ) {
    return this.prisma.productVariant.update({ where: { id }, data, include: variantInclude });
  }

  async countVariants(productId: string) {
    return this.prisma.productVariant.count({ where: { productId } });
  }

  // ─── PRICES ─────────────────────────────────────────────────

  async findPricesByVariant(variantId: string) {
    return this.prisma.productPrice.findMany({
      where: { variantId },
      orderBy: { minimumQuantity: 'asc' },
    });
  }

  async findPriceById(id: string) {
    return this.prisma.productPrice.findUnique({ where: { id } });
  }

  async createPrice(variantId: string, dto: CreatePriceDto) {
    return this.prisma.productPrice.create({
      data: {
        variantId,
        name: dto.name,
        minimumQuantity: dto.minimumQuantity,
        price: dto.price,
        isActive: dto.isActive ?? true,
      },
    });
  }

  async updatePrice(
    id: string,
    data: Partial<{ name: string; minimumQuantity: number; price: number; isActive: boolean }>,
  ) {
    return this.prisma.productPrice.update({ where: { id }, data });
  }

  async deletePrice(id: string) {
    return this.prisma.productPrice.delete({ where: { id } });
  }

  // ─── IMAGES ─────────────────────────────────────────────────

  async findImagesByProduct(productId: string) {
    return this.prisma.productImage.findMany({
      where: { productId },
      orderBy: { sortOrder: 'asc' },
    });
  }

  async findImagesByVariant(variantId: string) {
    return this.prisma.productImage.findMany({
      where: { variantId },
      orderBy: { sortOrder: 'asc' },
    });
  }

  async findImageById(id: string) {
    return this.prisma.productImage.findUnique({ where: { id } });
  }

  async createImage(dto: CreateImageDto) {
    return this.prisma.productImage.create({
      data: {
        productId: dto.productId ?? null,
        variantId: dto.variantId ?? null,
        url: dto.url,
        sortOrder: dto.sortOrder ?? 0,
      },
    });
  }

  async deleteImage(id: string) {
    return this.prisma.productImage.delete({ where: { id } });
  }
}
