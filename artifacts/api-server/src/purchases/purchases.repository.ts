import { Injectable } from '@nestjs/common';
import { Prisma, PurchaseStatus } from '@prisma/client';
import { PrismaService } from '../database/prisma.service';
import { QueryPurchaseDto } from './dto/query-purchase.dto';

type Tx = Prisma.TransactionClient;

const PURCHASE_INCLUDE = {
  supplier: { select: { id: true, code: true, name: true } },
  items: {
    include: {
      variant: {
        select: {
          id: true, code: true, name: true,
          product: { select: { id: true, code: true, name: true } },
        },
      },
    },
  },
};

@Injectable()
export class PurchasesRepository {
  constructor(private readonly prisma: PrismaService) {}

  async findAll(query: QueryPurchaseDto) {
    const { supplierId, status, page = 1, limit = 20 } = query;
    const skip = (page - 1) * limit;

    const where: Prisma.PurchaseWhereInput = {
      ...(supplierId ? { supplierId } : {}),
      ...(status ? { status } : {}),
    };

    const [data, total] = await Promise.all([
      this.prisma.purchase.findMany({
        where,
        skip,
        take: limit,
        orderBy: { purchaseDate: 'desc' },
        include: PURCHASE_INCLUDE,
      }),
      this.prisma.purchase.count({ where }),
    ]);

    return { data, total, page, limit };
  }

  async findById(id: string, tx?: Tx) {
    const db = tx ?? this.prisma;
    return db.purchase.findUnique({ where: { id }, include: PURCHASE_INCLUDE });
  }

  async findByNumber(purchaseNumber: string) {
    return this.prisma.purchase.findUnique({ where: { purchaseNumber }, include: PURCHASE_INCLUDE });
  }

  async findItemById(itemId: string, tx?: Tx) {
    const db = tx ?? this.prisma;
    return db.purchaseItem.findUnique({
      where: { id: itemId },
      include: {
        purchase: true,
        variant: { select: { id: true, code: true, name: true } },
      },
    });
  }

  async create(data: {
    purchaseNumber: string;
    supplierId: string;
    purchaseDate: Date;
    expectedDate?: Date;
    notes?: string;
    createdBy?: string;
    items: Array<{ variantId: string; orderedQuantity: number; unitCost: number; notes?: string }>;
  }) {
    return this.prisma.purchase.create({
      data: {
        purchaseNumber: data.purchaseNumber,
        supplierId: data.supplierId,
        purchaseDate: data.purchaseDate,
        expectedDate: data.expectedDate,
        notes: data.notes,
        createdBy: data.createdBy,
        items: {
          create: data.items.map((item) => ({
            variantId: item.variantId,
            orderedQuantity: item.orderedQuantity,
            unitCost: item.unitCost,
            notes: item.notes,
          })),
        },
      },
      include: PURCHASE_INCLUDE,
    });
  }

  async updateStatus(id: string, status: PurchaseStatus, tx?: Tx) {
    const db = tx ?? this.prisma;
    return db.purchase.update({
      where: { id },
      data: { status },
      include: PURCHASE_INCLUDE,
    });
  }

  async incrementItemReceived(itemId: string, quantity: number, tx?: Tx) {
    const db = tx ?? this.prisma;
    return db.purchaseItem.update({
      where: { id: itemId },
      data: { receivedQuantity: { increment: quantity } },
    });
  }

  /**
   * Generate the next purchase order number atomically using a PostgreSQL sequence.
   *
   * SELECT nextval('purchase_number_seq') is a single atomic DB operation — no two
   * concurrent callers ever receive the same value, eliminating the count()+1 race.
   *
   * Sequence bootstrapped by: pnpm prisma:sequences (prisma/sql/add-sequences.sql)
   * Format: PO-YYYY-NNNNN  (e.g. PO-2026-00003)
   */
  async generatePurchaseNumber(): Promise<string> {
    const year = new Date().getFullYear();
    const rows = await this.prisma.$queryRaw<[{ nextval: bigint }]>`
      SELECT nextval('purchase_number_seq')
    `;
    const seq = Number(rows[0].nextval);
    return `PO-${year}-${String(seq).padStart(5, '0')}`;
  }
}
