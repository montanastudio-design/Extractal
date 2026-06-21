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

  async findBySale(saleId: string, tx?: Tx) {
    const db = tx ?? this.prisma;
    return db.payment.findMany({
      where: { saleId },
      orderBy: { createdAt: 'asc' },
    });
  }

  async findAll(
    params: {
      saleId?: string;
      posSessionId?: string;
      status?: PaymentStatus;
      paymentMethod?: PaymentMethod;
      page?: number;
      limit?: number;
    },
    tx?: Tx,
  ) {
    const { saleId, posSessionId, status, paymentMethod, page = 1, limit = 20 } = params;
    const db   = tx ?? this.prisma;
    const skip = (page - 1) * limit;
    const where = {
      ...(saleId        ? { saleId }        : {}),
      ...(posSessionId  ? { posSessionId }  : {}),
      ...(status        ? { status }        : {}),
      ...(paymentMethod ? { paymentMethod } : {}),
    };
    const [data, total] = await Promise.all([
      db.payment.findMany({ where, skip, take: limit, orderBy: { createdAt: 'desc' } }),
      db.payment.count({ where }),
    ]);
    return { data, total, page, limit };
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
        saleId:        data.saleId,
        posSessionId:  data.posSessionId  ?? null,
        paymentMethod: data.paymentMethod,
        amount:        data.amount,
        reference:     data.reference     ?? null,
        status:        data.status        ?? PaymentStatus.PENDING,
        processedAt:   data.processedAt   ?? null,
        notes:         data.notes         ?? null,
      },
    });
  }

  async updateStatus(id: string, status: PaymentStatus, tx?: Tx) {
    const db = tx ?? this.prisma;
    return db.payment.update({
      where: { id },
      data: {
        status,
        processedAt: status === PaymentStatus.COMPLETED ? new Date() : undefined,
      },
    });
  }
}
