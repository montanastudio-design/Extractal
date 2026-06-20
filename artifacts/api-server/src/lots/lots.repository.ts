import { Injectable } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { PrismaService } from '../database/prisma.service';
import { QueryLotDto } from './dto/query-lot.dto';

type Tx = Prisma.TransactionClient;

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

  async findByCode(lotCode: string, tx?: Tx) {
    const db = tx ?? this.prisma;
    return db.lot.findUnique({ where: { lotCode: lotCode.toUpperCase() } });
  }

  async findByVariant(variantId: string) {
    return this.prisma.lot.findMany({
      where: { variantId },
      orderBy: { receivedAt: 'asc' },
      include: { variant: { select: { id: true, code: true, name: true } } },
    });
  }

  /**
   * FIFO: return available lots ordered oldest-first, with exclusive row locks.
   *
   * When called inside a transaction (tx provided), issues:
   *
   *   SELECT ... FROM lots
   *   WHERE "variantId" = ? AND "remainingQuantity" > 0
   *   ORDER BY "receivedAt" ASC
   *   FOR UPDATE
   *
   * FOR UPDATE acquires an exclusive row-level lock on every matched lot row for the
   * lifetime of the enclosing transaction.  A second concurrent transaction that calls
   * findFIFOLots for the same variant will block at this statement until the first
   * transaction commits or rolls back.  This eliminates the read-then-decrement race
   * where two transactions could see the same lot stock and both attempt to consume it.
   *
   * Without FOR UPDATE the DB CHECK constraint (remainingQuantity >= 0) still prevents
   * corruption — but it does so by failing one of the concurrent transactions with an
   * error.  FOR UPDATE converts that failure into an orderly queue: the second consumer
   * re-reads already-updated remainingQuantity values after the lock is released and
   * proceeds normally if sufficient stock remains.
   *
   * When called outside a transaction (no tx), falls back to a plain SELECT — locks
   * have no meaning outside a transaction scope.
   *
   * NOTE: Prisma's $queryRaw returns PostgreSQL NUMERIC columns as JavaScript strings
   * (the pg driver avoids floating-point precision loss).  Callers that use
   * lot.unitCost.toString() work correctly whether unitCost is a string or Decimal.
   */
  async findFIFOLots(variantId: string, tx?: Tx) {
    if (!tx) {
      // Outside a transaction — locks would be released immediately anyway, skip them.
      return this.prisma.lot.findMany({
        where: { variantId, remainingQuantity: { gt: 0 } },
        orderBy: { receivedAt: 'asc' },
      });
    }

    // Inside a transaction — acquire exclusive row locks on the candidate lot rows.
    return tx.$queryRaw<Array<{
      id: string;
      variantId: string;
      lotCode: string;
      supplierReference: string | null;
      receivedAt: Date;
      unitCost: string;          // NUMERIC returned as string by the pg driver
      initialQuantity: number;
      remainingQuantity: number;
      notes: string | null;
      createdAt: Date;
      updatedAt: Date;
    }>>`
      SELECT
        id,
        "variantId",
        "lotCode",
        "supplierReference",
        "receivedAt",
        "unitCost",
        "initialQuantity",
        "remainingQuantity",
        notes,
        "createdAt",
        "updatedAt"
      FROM lots
      WHERE "variantId" = ${variantId}
        AND "remainingQuantity" > 0
      ORDER BY "receivedAt" ASC
      FOR UPDATE
    `;
  }

  async create(
    data: {
      variantId: string;
      lotCode: string;
      supplierReference?: string;
      receivedAt: Date;
      unitCost: number;
      initialQuantity: number;
      notes?: string;
    },
    tx?: Tx,
  ) {
    const db = tx ?? this.prisma;
    return db.lot.create({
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

  /**
   * Decrement remainingQuantity. The DB CHECK constraint (remaining >= 0)
   * is the final safety net if concurrent requests race past application validation.
   */
  async decrementRemaining(lotId: string, amount: number, tx?: Tx) {
    const db = tx ?? this.prisma;
    return db.lot.update({
      where: { id: lotId },
      data: { remainingQuantity: { decrement: amount } },
    });
  }
}
