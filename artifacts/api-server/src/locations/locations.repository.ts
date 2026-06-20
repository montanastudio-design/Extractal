import { Injectable } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { PrismaService } from '../database/prisma.service';
import { CreateLocationDto } from './dto/create-location.dto';
import { QueryLocationDto } from './dto/query-location.dto';

@Injectable()
export class LocationsRepository {
  constructor(private readonly prisma: PrismaService) {}

  async findAll(query: QueryLocationDto) {
    const { unitId, parentLocationId, rootOnly, search, includeInactive, page = 1, limit = 20 } = query;
    const skip = (page - 1) * limit;

    const where: Prisma.LocationWhereInput = {
      // Phase 6.7: only show active locations by default
      ...(includeInactive ? {} : { isActive: true }),
      ...(unitId ? { unitId } : {}),
      ...(rootOnly ? { parentLocationId: null } : {}),
      ...(parentLocationId && !rootOnly ? { parentLocationId } : {}),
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
      this.prisma.location.findMany({
        where,
        skip,
        take: limit,
        orderBy: [{ unitId: 'asc' }, { code: 'asc' }],
        include: {
          unit: { select: { id: true, code: true, name: true, type: true } },
          parentLocation: { select: { id: true, code: true, name: true } },
          _count: { select: { children: true } },
        },
      }),
      this.prisma.location.count({ where }),
    ]);

    return { data, total, page, limit };
  }

  async findById(id: string) {
    return this.prisma.location.findUnique({
      where: { id },
      include: {
        unit: { select: { id: true, code: true, name: true, type: true } },
        parentLocation: { select: { id: true, code: true, name: true } },
        children: {
          select: { id: true, code: true, name: true },
          orderBy: { code: 'asc' },
          where: { isActive: true },
        },
      },
    });
  }

  async findByUnitAndCode(unitId: string, code: string) {
    return this.prisma.location.findUnique({
      where: { unitId_code: { unitId, code: code.toUpperCase() } },
    });
  }

  async getAncestors(locationId: string): Promise<Array<{ id: string; code: string; name: string }>> {
    const ancestors: Array<{ id: string; code: string; name: string }> = [];
    let current = await this.prisma.location.findUnique({
      where: { id: locationId },
      select: { id: true, code: true, name: true, parentLocationId: true },
    });
    while (current?.parentLocationId) {
      current = await this.prisma.location.findUnique({
        where: { id: current.parentLocationId },
        select: { id: true, code: true, name: true, parentLocationId: true },
      });
      if (current) ancestors.unshift(current);
    }
    return ancestors;
  }

  async create(dto: CreateLocationDto) {
    return this.prisma.location.create({
      data: {
        unitId: dto.unitId,
        code: dto.code.toUpperCase(),
        name: dto.name,
        description: dto.description,
        parentLocationId: dto.parentLocationId ?? null,
      },
      include: {
        unit: { select: { id: true, code: true, name: true, type: true } },
        parentLocation: { select: { id: true, code: true, name: true } },
        _count: { select: { children: true } },
      },
    });
  }

  async update(
    id: string,
    data: Partial<{ name: string; description: string; parentLocationId: string | null }>,
  ) {
    return this.prisma.location.update({
      where: { id },
      data,
      include: {
        unit: { select: { id: true, code: true, name: true, type: true } },
        parentLocation: { select: { id: true, code: true, name: true } },
        _count: { select: { children: true } },
      },
    });
  }

  /**
   * Phase 6.7: soft-deactivate instead of physical delete.
   * Sets isActive = false. The record is preserved for historical integrity.
   */
  async deactivate(id: string) {
    return this.prisma.location.update({
      where: { id },
      data: { isActive: false },
    });
  }

  async countChildren(parentLocationId: string) {
    return this.prisma.location.count({ where: { parentLocationId, isActive: true } });
  }
}
