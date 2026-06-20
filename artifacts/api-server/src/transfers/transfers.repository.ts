import { Injectable } from '@nestjs/common';
import { Prisma, TransferStatus } from '@prisma/client';
import { PrismaService } from '../database/prisma.service';
import { QueryTransferDto } from './dto/query-transfer.dto';

type Tx = Prisma.TransactionClient;

const TRANSFER_INCLUDE = {
  sourceLocation: {
    select: {
      id: true, code: true, name: true,
      unit: { select: { id: true, code: true, name: true, type: true } },
    },
  },
  destinationLocation: {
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
    },
  },
};

@Injectable()
export class TransfersRepository {
  constructor(private readonly prisma: PrismaService) {}

  async findAll(query: QueryTransferDto) {
    const { sourceLocationId, destinationLocationId, status, page = 1, limit = 20 } = query;
    const skip = (page - 1) * limit;

    const where: Prisma.TransferWhereInput = {
      ...(sourceLocationId ? { sourceLocationId } : {}),
      ...(destinationLocationId ? { destinationLocationId } : {}),
      ...(status ? { status } : {}),
    };

    const [data, total] = await Promise.all([
      this.prisma.transfer.findMany({
        where,
        skip,
        take: limit,
        orderBy: { transferDate: 'desc' },
        include: TRANSFER_INCLUDE,
      }),
      this.prisma.transfer.count({ where }),
    ]);

    return { data, total, page, limit };
  }

  async findById(id: string, tx?: Tx) {
    const db = tx ?? this.prisma;
    return db.transfer.findUnique({ where: { id }, include: TRANSFER_INCLUDE });
  }

  async create(data: {
    transferNumber: string;
    sourceLocationId: string;
    destinationLocationId: string;
    transferDate: Date;
    notes?: string;
    createdBy?: string;
    items: Array<{ variantId: string; quantity: number; notes?: string }>;
  }) {
    return this.prisma.transfer.create({
      data: {
        transferNumber: data.transferNumber,
        sourceLocationId: data.sourceLocationId,
        destinationLocationId: data.destinationLocationId,
        transferDate: data.transferDate,
        notes: data.notes,
        createdBy: data.createdBy,
        items: {
          create: data.items.map((item) => ({
            variantId: item.variantId,
            quantity: item.quantity,
            notes: item.notes,
          })),
        },
      },
      include: TRANSFER_INCLUDE,
    });
  }

  async updateStatus(id: string, status: TransferStatus, tx?: Tx) {
    const db = tx ?? this.prisma;
    return db.transfer.update({
      where: { id },
      data: { status },
      include: TRANSFER_INCLUDE,
    });
  }

  async markAllItemsReceived(transferId: string, tx?: Tx) {
    const db = tx ?? this.prisma;
    const items = await db.transferItem.findMany({ where: { transferId } });
    await Promise.all(
      items.map((item) =>
        db.transferItem.update({
          where: { id: item.id },
          data: { receivedQuantity: item.quantity },
        }),
      ),
    );
  }

  /**
   * Generate the next transfer number atomically using a PostgreSQL sequence.
   *
   * SELECT nextval('transfer_number_seq') is a single atomic DB operation — no two
   * concurrent callers ever receive the same value, eliminating the count()+1 race.
   *
   * Sequence bootstrapped by: pnpm prisma:sequences (prisma/sql/add-sequences.sql)
   * Format: TR-YYYY-NNNNN  (e.g. TR-2026-00009)
   */
  async generateTransferNumber(): Promise<string> {
    const year = new Date().getFullYear();
    const rows = await this.prisma.$queryRaw<[{ nextval: bigint }]>`
      SELECT nextval('transfer_number_seq')
    `;
    const seq = Number(rows[0].nextval);
    return `TR-${year}-${String(seq).padStart(5, '0')}`;
  }
}
