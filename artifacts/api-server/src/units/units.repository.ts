import { Injectable } from '@nestjs/common';
import { Prisma, UnitType, UnitStatus } from '@prisma/client';
import { PrismaService } from '../database/prisma.service';
import { CreateUnitDto } from './dto/create-unit.dto';
import { QueryUnitDto } from './dto/query-unit.dto';

@Injectable()
export class UnitsRepository {
  constructor(private readonly prisma: PrismaService) {}

  async findAll(query: QueryUnitDto) {
    const { type, status, search, page = 1, limit = 20 } = query;
    const skip = (page - 1) * limit;

    const where: Prisma.UnitWhereInput = {
      ...(type ? { type } : {}),
      ...(status ? { status } : {}),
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
      this.prisma.unit.findMany({
        where,
        skip,
        take: limit,
        orderBy: { createdAt: 'desc' },
        include: {
          _count: { select: { locations: true, cashRegisters: true } },
        },
      }),
      this.prisma.unit.count({ where }),
    ]);

    return { data, total, page, limit };
  }

  async findById(id: string) {
    return this.prisma.unit.findUnique({
      where: { id },
      include: {
        _count: { select: { locations: true, cashRegisters: true } },
      },
    });
  }

  async findByCode(code: string) {
    return this.prisma.unit.findUnique({ where: { code: code.toUpperCase() } });
  }

  async findByType(type: UnitType) {
    return this.prisma.unit.findMany({
      where: { type, status: UnitStatus.ACTIVE },
      orderBy: { name: 'asc' },
    });
  }

  async create(dto: CreateUnitDto) {
    return this.prisma.unit.create({
      data: {
        code: dto.code.toUpperCase(),
        name: dto.name,
        description: dto.description,
        type: dto.type,
      },
      include: {
        _count: { select: { locations: true, cashRegisters: true } },
      },
    });
  }

  async update(id: string, data: Partial<{ name: string; description: string; status: UnitStatus }>) {
    return this.prisma.unit.update({
      where: { id },
      data,
      include: {
        _count: { select: { locations: true, cashRegisters: true } },
      },
    });
  }

  async countLocations(unitId: string) {
    return this.prisma.location.count({ where: { unitId } });
  }

  async countCashRegisters(unitId: string) {
    return this.prisma.cashRegister.count({ where: { unitId } });
  }

  async delete(id: string) {
    return this.prisma.unit.delete({ where: { id } });
  }
}
