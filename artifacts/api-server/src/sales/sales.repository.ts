import { Injectable } from '@nestjs/common';
import { Prisma, SaleStatus } from '@prisma/client';
import { PrismaService } from '../database/prisma.service';

type Tx = Prisma.TransactionClient;

export interface QuerySaleParams {
  unitId?: string;
  posSessionId?: string;
  customerId?: string;
  status?: SaleStatus;
  page?: number;
  limit?: number;
}

/**
 * Lightweight include shape used for all Sale queries.
 *
 * Items include variant (id/code/name + product summary) and FIFO lot rows.
 * Payments are included at the sale level for balance reconciliation.
 * Heavy variant detail (prices, images) is excluded — callers that need it
 * issue a separate ProductsRepository query.
 */
const SALE_INCLUDE = {
  customer: { select: { id: true, code: true, name: true, customerType: true } },
  cashRegister: { select: { id: true, code: true, name: true } },
  posSession: { select: { id: true, sessionNumber: true, status: true } },
  sourceLocation: {
    select: {
      id: true, code: true, name: true,
      unit: { select: { id: true, code: true, name: true, type: true } },
    },
  },
  items: {
    include: {
      variant: {
        select: {
          id: true, code: true, name: true,
          product: { select: { id: true, code: true, name: true } },
        },
      },
      lots: true,
    },
  },
  payments: true,
};

@Injectable()
export class SalesRepository {
  constructor(private readonly prisma: PrismaService) {}

  async findAll(params: QuerySaleParams = {}) {
    const { unitId, posSessionId, customerId, status, page = 1, limit = 20 } = params;
    const skip = (page - 1) * limit;

    const where: Prisma.SaleWhereInput = {
      ...(unitId ? { unitId } : {}),
      ...(posSessionId ? { posSessionId } : {}),
      ...(customerId ? { customerId } : {}),
      ...(status ? { status } : {}),
    };

    const [data, total] = await Promise.all([
      this.prisma.sale.findMany({
        where,
        skip,
        take: limit,
        orderBy: { saleDate: 'desc' },
        include: SALE_INCLUDE,
      }),
      this.prisma.sale.count({ where }),
    ]);

    return { data, total, page, limit };
  }

  async findById(id: string, tx?: Tx) {
    const db = tx ?? this.prisma;
    return db.sale.findUnique({ where: { id }, include: SALE_INCLUDE });
  }

  async findByNumber(saleNumber: string) {
    return this.prisma.sale.findUnique({ where: { saleNumber }, include: SALE_INCLUDE });
  }

  /**
   * Create a new Sale in DRAFT status (header only — no items).
   *
   * Items are written separately by the service layer once the draft exists.
   * Accepts an optional Prisma.TransactionClient so the caller can wrap
   * draft creation + initial item insertion in one atomic transaction.
   *
   * WHY saleDate comes from the caller rather than defaulting to now():
   *   Offline POS devices may sync sales after the fact. Allowing the caller
   *   to supply saleDate preserves the true transaction timestamp.
   */
  async createDraft(
    data: {
      saleNumber: string;
      unitId: string;
      cashRegisterId?: string;
      posSessionId?: string;
      userId: string;
      customerId?: string;
      sourceLocationId: string;
      saleDate: Date;
      subtotal: number;
      taxAmount?: number;
      discountAmount?: number;
      totalAmount: number;
      notes?: string;
    },
    tx?: Tx,
  ) {
    const db = tx ?? this.prisma;
    return db.sale.create({
      data: {
        saleNumber: data.saleNumber,
        unitId: data.unitId,
        cashRegisterId: data.cashRegisterId ?? null,
        posSessionId: data.posSessionId ?? null,
        userId: data.userId,
        customerId: data.customerId ?? null,
        sourceLocationId: data.sourceLocationId,
        status: 'DRAFT',
        saleDate: data.saleDate,
        subtotal: data.subtotal,
        taxAmount: data.taxAmount ?? 0,
        discountAmount: data.discountAmount ?? 0,
        totalAmount: data.totalAmount,
        notes: data.notes ?? null,
      },
      include: SALE_INCLUDE,
    });
  }

  async update(
    id: string,
    data: Partial<{
      status: SaleStatus;
      subtotal: number;
      taxAmount: number;
      discountAmount: number;
      totalAmount: number;
      notes: string | null;
      completedAt: Date | null;
      cancelledAt: Date | null;
      invoiceId: string | null;
    }>,
    tx?: Tx,
  ) {
    const db = tx ?? this.prisma;
    return db.sale.update({ where: { id }, data, include: SALE_INCLUDE });
  }

  async findItems(saleId: string) {
    return this.prisma.saleItem.findMany({
      where: { saleId },
      include: {
        variant: {
          select: {
            id: true, code: true, name: true,
            product: { select: { id: true, code: true, name: true } },
          },
        },
        lots: true,
      },
    });
  }

  async findPayments(saleId: string) {
    return this.prisma.payment.findMany({
      where: { saleId },
      orderBy: { createdAt: 'asc' },
    });
  }

  /**
   * Generate the next sale number atomically using a PostgreSQL sequence.
   *
   * SELECT nextval('sale_number_seq') is a single atomic DB operation — no two
   * concurrent callers ever receive the same value, eliminating the count()+1 race.
   *
   * Sequence bootstrapped by: prisma/manual-migrations/phase-7-1.sql
   * Format: SALE-NNNNNN  (e.g. SALE-000001)
   *
   * NOTE: nextval() returns a PostgreSQL bigint. In Prisma $queryRaw this
   * arrives as a JavaScript BigInt. Wrap with Number() before formatting.
   */
  async generateSaleNumber(): Promise<string> {
    const rows = await this.prisma.$queryRaw<[{ nextval: bigint }]>`
      SELECT nextval('sale_number_seq')
    `;
    const seq = Number(rows[0].nextval);
    return `SALE-${String(seq).padStart(6, '0')}`;
  }
}
