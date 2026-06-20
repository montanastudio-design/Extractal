import { Injectable } from '@nestjs/common';
import { CategoriesRepository } from './categories.repository';
import { EventsService } from '../events/events.service';
import { PrismaService } from '../database/prisma.service';
import { CreateCategoryDto } from './dto/create-category.dto';
import { UpdateCategoryDto } from './dto/update-category.dto';
import { QueryCategoryDto } from './dto/query-category.dto';
import { LoggingService } from '../logging/logging.service';
import {
  NotFoundException,
  ConflictException,
  ValidationException,
} from '../common/exceptions/business.exception';

@Injectable()
export class CategoriesService {
  constructor(
    private readonly categoriesRepository: CategoriesRepository,
    private readonly eventsService: EventsService,
    private readonly prisma: PrismaService,
    private readonly logger: LoggingService,
  ) {}

  async findAll(query: QueryCategoryDto) {
    return this.categoriesRepository.findAll(query);
  }

  async findById(id: string) {
    const category = await this.categoriesRepository.findById(id);
    if (!category) throw new NotFoundException('Category', id);
    return category;
  }

  async create(dto: CreateCategoryDto, userId?: string) {
    const existing = await this.categoriesRepository.findByCode(dto.code);
    if (existing) {
      throw new ConflictException(`Category with code '${dto.code.toUpperCase()}' already exists`);
    }

    if (dto.parentCategoryId) {
      const parent = await this.categoriesRepository.findById(dto.parentCategoryId);
      if (!parent) throw new NotFoundException('Parent category', dto.parentCategoryId);
    }

    const category = await this.categoriesRepository.create(dto);

    await this.audit('CREATE', 'category', category.id, null, category, userId);

    this.eventsService.publish(
      this.eventsService.createEvent('category.created', 'Category', category.id, {
        code: category.code,
        name: category.name,
        parentCategoryId: category.parentCategoryId,
      }, { userId }),
    );

    this.logger.log(`Category created: ${category.code}`, 'CategoriesService');
    return category;
  }

  async update(id: string, dto: UpdateCategoryDto, userId?: string) {
    const category = await this.findById(id);

    if (dto.parentCategoryId !== undefined) {
      if (dto.parentCategoryId === id) {
        throw new ValidationException({ parentCategoryId: 'A category cannot be its own parent' });
      }
      if (dto.parentCategoryId) {
        const parent = await this.categoriesRepository.findById(dto.parentCategoryId);
        if (!parent) throw new NotFoundException('Parent category', dto.parentCategoryId);

        const ancestors = await this.categoriesRepository.getAncestors(dto.parentCategoryId);
        if (ancestors.some((a) => a.id === id)) {
          throw new ValidationException({
            parentCategoryId: 'Setting this parent would create a circular hierarchy',
          });
        }
      }
    }

    const updated = await this.categoriesRepository.update(id, {
      ...(dto.name !== undefined ? { name: dto.name } : {}),
      ...(dto.description !== undefined ? { description: dto.description } : {}),
      ...(dto.parentCategoryId !== undefined ? { parentCategoryId: dto.parentCategoryId } : {}),
      ...(dto.isActive !== undefined ? { isActive: dto.isActive } : {}),
    });

    await this.audit('UPDATE', 'category', id, category, updated, userId);

    this.eventsService.publish(
      this.eventsService.createEvent('category.updated', 'Category', id, { changes: dto }, { userId }),
    );

    this.logger.log(`Category updated: ${category.code}`, 'CategoriesService');
    return updated;
  }

  async activate(id: string, userId?: string) {
    return this.update(id, { isActive: true }, userId);
  }

  async deactivate(id: string, userId?: string) {
    return this.update(id, { isActive: false }, userId);
  }

  async delete(id: string, userId?: string) {
    const category = await this.findById(id);

    const childCount = await this.categoriesRepository.countChildren(id);
    if (childCount > 0) {
      throw new ConflictException(
        `Cannot delete category '${category.code}': it has ${childCount} child categor${childCount === 1 ? 'y' : 'ies'}`,
      );
    }

    const productCount = await this.categoriesRepository.countProducts(id);
    if (productCount > 0) {
      throw new ConflictException(
        `Cannot delete category '${category.code}': it has ${productCount} product${productCount === 1 ? '' : 's'} assigned`,
      );
    }

    await this.categoriesRepository.delete(id);
    await this.audit('DELETE', 'category', id, category, null, userId);
    this.logger.log(`Category deleted: ${category.code}`, 'CategoriesService');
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
