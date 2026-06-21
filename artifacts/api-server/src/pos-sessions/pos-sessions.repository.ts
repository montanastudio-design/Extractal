import { Injectable } from '@nestjs/common';
import { Prisma, PosSessionStatus, PaymentStatus, PaymentMethod } from '@prisma/client';
import { PrismaService } from '../database/prisma.service';

type Tx = Prisma.TransactionClient;

export interface QueryPosSessionParams {
  cashRegisterId?: string;
  status?: PosSessionStatus;
  page?: number;
  limit?: number;
}

const POS_SESSION_INCLUDE = {
  cashRegister: { select: { id: true, code: true, name: true } },
};

@Injectable()
export class PosSessionsRepository {
  constructor(private readonly prisma: PrismaService) {}

  async findAll(params: QueryPosSessionParams = {}, tx?: Tx) {
    const { cashRegisterId, status, page = 1, limit = 20 } = params;
    const db   = tx ?? this.prisma;
    const skip = (page - 1) * limit;

    const where: Prisma.PosSessionWhereInput = {
      ...(cashRegisterId ? { cashRegisterId } : {}),
      ...(status ? { status } : {}),
    };

    const [data, total] = await Promise.all([
      db.posSession.findMany({
        where,
        skip,
        take: limit,
        orderBy: { openedAt: 'desc' },
        include: POS_SESSION_INCLUDE,
      }),
      db.posSession.count({ where }),
    ]);

    return { data, total, page, limit };
  }

  async findById(id: string, tx?: Tx) {
    const db = tx ?? this.prisma;
    return db.posSession.findUnique({ where: { id }, include: POS_SESSION_INCLUDE });
  }

  async findBySessionNumber(sessionNumber: string) {
    return this.prisma.posSession.findUnique({
      where: { sessionNumber },
      include: POS_SESSION_INCLUDE,
    });
  }

  /**
   * Return the single OPEN session for a given CashRegister, or null.
   *
   * The partial unique index pos_sessions_one_open_per_register guarantees
   * at most one OPEN session exists per register at any time — making the
   * result unambiguous without LIMIT 1.
   */
  async findOpenByCashRegister(cashRegisterId: string, tx?: Tx) {
    const db = tx ?? this.prisma;
    return db.posSession.findFirst({
      where: { cashRegisterId, status: PosSessionStatus.OPEN },
      include: POS_SESSION_INCLUDE,
    });
  }

  /**
   * Return all COMPLETED CASH payment amounts for a given POS session.
   * Used inside close/force-close transactions for reconciliation.
   */
  async findCompletedCashPaymentsBySession(
    posSessionId: string,
    tx?: Tx,
  ): Promise<Array<{ amount: Prisma.Decimal }>> {
    const db = tx ?? this.prisma;
    return db.payment.findMany({
      where: {
        posSessionId,
        status:        PaymentStatus.COMPLETED,
        paymentMethod: PaymentMethod.CASH,
      },
      select: { amount: true },
    });
  }

  async create(
    data: {
      sessionNumber:  string;
      cashRegisterId: string;
      userId:         string;
      openingFloat:   number;
      notes?:         string;
    },
    tx?: Tx,
  ) {
    const db = tx ?? this.prisma;
    return db.posSession.create({
      data: {
        sessionNumber:  data.sessionNumber,
        cashRegisterId: data.cashRegisterId,
        userId:         data.userId,
        status:         PosSessionStatus.OPEN,
        openingFloat:   data.openingFloat,
        notes:          data.notes ?? null,
      },
      include: POS_SESSION_INCLUDE,
    });
  }

  async update(
    id: string,
    data: Partial<{
      status:       PosSessionStatus;
      closedAt:     Date | null;
      closingFloat: number | null;
      notes:        string | null;
    }>,
    tx?: Tx,
  ) {
    const db = tx ?? this.prisma;
    return db.posSession.update({ where: { id }, data, include: POS_SESSION_INCLUDE });
  }

  /**
   * Generate the next session number atomically using a PostgreSQL sequence.
   *
   * nextval('pos_session_number_seq') is a single atomic DB operation — no
   * two concurrent callers ever receive the same value, eliminating the
   * count()+1 race.
   *
   * IMPORTANT: PostgreSQL sequences are NON-TRANSACTIONAL. A consumed sequence
   * value is never rolled back, even if the surrounding transaction is aborted.
   * Sequence gaps are acceptable and expected. Session numbers are not required
   * to be gapless.
   *
   * Sequence bootstrapped by: prisma/manual-migrations/phase-7-1.sql
   * Format: SESS-NNNNNN  (e.g. SESS-000001)
   *
   * NOTE: nextval() returns a PostgreSQL bigint. In Prisma $queryRaw this
   * arrives as a JavaScript BigInt. Wrap with Number() before formatting.
   */
  async generateSessionNumber(): Promise<string> {
    const rows = await this.prisma.$queryRaw<[{ nextval: bigint }]>`
      SELECT nextval('pos_session_number_seq')
    `;
    const seq = Number(rows[0].nextval);
    return `SESS-${String(seq).padStart(6, '0')}`;
  }
}
