import { Injectable } from '@nestjs/common';
import { Prisma, CashRegisterStatus } from '@prisma/client';
import { PrismaService } from '../database/prisma.service';
import { CreateCashRegisterDto } from './dto/create-cash-register.dto';
import { QueryCashRegisterDto } from './dto/query-cash-register.dto';

@Injectable()
export class CashRegistersRepository {
  constructor(private readonly prisma: PrismaService) {}

  async findAll(query: QueryCashRegisterDto) {
    const { unitId, status, search, page = 1, limit = 20 } = query;
    const skip = (page - 1) * limit;

    const where: Prisma.CashRegisterWhereInput = {
      ...(unitId ? { unitId } : {}),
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
      this.prisma.cashRegister.findMany({
        where,
        skip,
        take: limit,
        orderBy: [{ unitId: 'asc' }, { code: 'asc' }],
        include: {
          unit: { select: { id: true, code: true, name: true, type: true } },
        },
      }),
      this.prisma.cashRegister.count({ where }),
    ]);

    return { data, total, page, limit };
  }

  async findById(id: string) {
    return this.prisma.cashRegister.findUnique({
      where: { id },
      include: {
        unit: { select: { id: true, code: true, name: true, type: true } },
      },
    });
  }

  async findByCode(code: string) {
    return this.prisma.cashRegister.findUnique({ where: { code: code.toUpperCase() } });
  }

  async findByUnit(unitId: string) {
    return this.prisma.cashRegister.findMany({
      where: { unitId, status: CashRegisterStatus.ACTIVE },
      orderBy: { code: 'asc' },
      include: { unit: { select: { id: true, code: true, name: true, type: true } } },
    });
  }

  async create(dto: CreateCashRegisterDto) {
    return this.prisma.cashRegister.create({
      data: {
        unitId: dto.unitId,
        code: dto.code.toUpperCase(),
        name: dto.name,
      },
      include: {
        unit: { select: { id: true, code: true, name: true, type: true } },
      },
    });
  }

  async update(
    id: string,
    data: Partial<{ name: string; status: CashRegisterStatus }>,
  ) {
    return this.prisma.cashRegister.update({
      where: { id },
      data,
      include: {
        unit: { select: { id: true, code: true, name: true, type: true } },
      },
    });
  }

  async delete(id: string) {
    return this.prisma.cashRegister.delete({ where: { id } });
  }
}
