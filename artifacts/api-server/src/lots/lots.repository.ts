import { Injectable } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { PrismaService } from '../database/prisma.service';
import { QueryLotDto } from './dto/query-lot.dto';

@Injectable()
export class LotsRepository {
  constructor(private readonly prisma: PrismaService) {}

  async findAll(query: QueryLotDto) {
    const { variantId, hasStock, search, page = 1, limit = 20 } = query;
    const skip = (page - 1) * limit;

    const where: Prisma.LotWhereInput = {
      ...(variantId ? { variantId } : {}),
      ...(hasStock ? { remainingQuantity: { gt: 0 } } : {}),
      ...(search
        ? {
            OR: [
              { lotCode: { contains: search, mode: 'insensitive' } },
              { supplierReference: { contains: search, mode: 'insensitive' } },
            ],
          }
        : {}),
    };

    const [data, total] = await Promise.all([
      this.prisma.lot.findMany({
        where,
        skip,
        take: limit,
        orderBy: { receivedAt: 'desc' },
        include: {
          variant: { select: { id: true, code: true, name: true, productId: true } },
          _count: { select: { inventoryMovements: true } },
        },
      }),
      this.prisma.lot.count({ where }),
    ]);

    return { data, total, page, limit };
  }

  async findById(id: string) {
    return this.prisma.lot.findUnique({
      where: { id },
      include: {
        variant: {
          select: {
            id: true, code: true, name: true,
            product: { select: { id: true, code: true, name: true } },
          },
        },
        inventoryMovements: { orderBy: { createdAt: 'asc' }, take: 100 },
      },
    });
  }

  async findByCode(lotCode: string) {
    return this.prisma.lot.findUnique({ where: { lotCode: lotCode.toUpperCase() } });
  }

  async findByVariant(variantId: string) {
    return this.prisma.lot.findMany({
      where: { variantId },
      orderBy: { receivedAt: 'asc' },
      include: { variant: { select: { id: true, code: true, name: true } } },
    });
  }

  // FIFO: return available lots for this variant ordered by receivedAt ASC
  async findFIFOLots(variantId: string) {
    return this.prisma.lot.findMany({
      where: { variantId, remainingQuantity: { gt: 0 } },
      orderBy: { receivedAt: 'asc' },
    });
  }

  async create(data: {
    variantId: string;
    lotCode: string;
    supplierReference?: string;
    receivedAt: Date;
    unitCost: number;
    initialQuantity: number;
    notes?: string;
  }) {
    return this.prisma.lot.create({
      data: {
        variantId: data.variantId,
        lotCode: data.lotCode.toUpperCase(),
        supplierReference: data.supplierReference,
        receivedAt: data.receivedAt,
        unitCost: data.unitCost,
        initialQuantity: data.initialQuantity,
        remainingQuantity: data.initialQuantity,
        notes: data.notes,
      },
      include: {
        variant: { select: { id: true, code: true, name: true } },
      },
    });
  }

  async decrementRemaining(lotId: string, amount: number) {
    return this.prisma.lot.update({
      where: { id: lotId },
      data: { remainingQuantity: { decrement: amount } },
    });
  }
}
