import { Injectable } from '@nestjs/common';
import { Prisma, PaymentMethod, PaymentStatus } from '@prisma/client';
import { PrismaService } from '../database/prisma.service';

type Tx = Prisma.TransactionClient;

@Injectable()
export class PaymentsRepository {
  constructor(private readonly prisma: PrismaService) {}

  async findById(id: string, tx?: Tx) {
    const db = tx ?? this.prisma;
    return db.payment.findUnique({ where: { id } });
  }

  async findBySale(saleId: string) {
    return this.prisma.payment.findMany({
      where: { saleId },
      orderBy: { createdAt: 'asc' },
    });
  }

  async create(
    data: {
      saleId: string;
      posSessionId?: string;
      paymentMethod: PaymentMethod;
      amount: number;
      reference?: string;
      status?: PaymentStatus;
      processedAt?: Date;
      notes?: string;
    },
    tx?: Tx,
  ) {
    const db = tx ?? this.prisma;
    return db.payment.create({
      data: {
        saleId: data.saleId,
        posSessionId: data.posSessionId ?? null,
        paymentMethod: data.paymentMethod,
        amount: data.amount,
        reference: data.reference ?? null,
        status: data.status ?? 'PENDING',
        processedAt: data.processedAt ?? null,
        notes: data.notes ?? null,
      },
    });
  }

  async updateStatus(id: string, status: PaymentStatus, tx?: Tx) {
    const db = tx ?? this.prisma;
    return db.payment.update({ where: { id }, data: { status } });
  }
}
