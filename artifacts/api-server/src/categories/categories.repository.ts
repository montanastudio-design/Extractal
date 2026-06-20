import { Injectable } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { PrismaService } from '../database/prisma.service';
import { CreateCategoryDto } from './dto/create-category.dto';
import { QueryCategoryDto } from './dto/query-category.dto';

@Injectable()
export class CategoriesRepository {
  constructor(private readonly prisma: PrismaService) {}

  async findAll(query: QueryCategoryDto) {
    const { parentCategoryId, rootOnly, isActive, search, page = 1, limit = 20 } = query;
    const skip = (page - 1) * limit;

    const where: Prisma.CategoryWhereInput = {
      ...(rootOnly ? { parentCategoryId: null } : {}),
      ...(parentCategoryId && !rootOnly ? { parentCategoryId } : {}),
      ...(isActive !== undefined ? { isActive } : {}),
      ...(search
        ? {
            OR: [
              { name: { contains: search, mode: 'insensitive' } },
              { code: { contains: search, mode: 'insensitive' } },
            ],
          }
        : {}),
    };

    const [data, total] = await Promise.all([
      this.prisma.category.findMany({
        where,
        skip,
        take: limit,
        orderBy: [{ parentCategoryId: 'asc' }, { code: 'asc' }],
        include: {
          parentCategory: { select: { id: true, code: true, name: true } },
          _count: { select: { childrenCategories: true, products: true } },
        },
      }),
      this.prisma.category.count({ where }),
    ]);

    return { data, total, page, limit };
  }

  async findById(id: string) {
    return this.prisma.category.findUnique({
      where: { id },
      include: {
        parentCategory: { select: { id: true, code: true, name: true } },
        childrenCategories: {
          where: { isActive: true },
          select: { id: true, code: true, name: true, isActive: true },
          orderBy: { code: 'asc' },
        },
        _count: { select: { products: true } },
      },
    });
  }

  async findByCode(code: string) {
    return this.prisma.category.findUnique({ where: { code: code.toUpperCase() } });
  }

  async getAncestors(categoryId: string): Promise<Array<{ id: string; code: string; name: string }>> {
    const ancestors: Array<{ id: string; code: string; name: string }> = [];
    let current = await this.prisma.category.findUnique({
      where: { id: categoryId },
      select: { id: true, code: true, name: true, parentCategoryId: true },
    });
    while (current?.parentCategoryId) {
      current = await this.prisma.category.findUnique({
        where: { id: current.parentCategoryId },
        select: { id: true, code: true, name: true, parentCategoryId: true },
      });
      if (current) ancestors.unshift(current);
    }
    return ancestors;
  }

  async create(dto: CreateCategoryDto) {
    return this.prisma.category.create({
      data: {
        code: dto.code.toUpperCase(),
        name: dto.name,
        description: dto.description,
        parentCategoryId: dto.parentCategoryId ?? null,
      },
      include: {
        parentCategory: { select: { id: true, code: true, name: true } },
        _count: { select: { childrenCategories: true, products: true } },
      },
    });
  }

  async update(
    id: string,
    data: Partial<{
      name: string;
      description: string;
      parentCategoryId: string | null;
      isActive: boolean;
    }>,
  ) {
    return this.prisma.category.update({
      where: { id },
      data,
      include: {
        parentCategory: { select: { id: true, code: true, name: true } },
        _count: { select: { childrenCategories: true, products: true } },
      },
    });
  }

  async delete(id: string) {
    return this.prisma.category.delete({ where: { id } });
  }

  async countChildren(parentCategoryId: string) {
    return this.prisma.category.count({ where: { parentCategoryId } });
  }

  async countProducts(categoryId: string) {
    return this.prisma.product.count({ where: { categoryId } });
  }
}
