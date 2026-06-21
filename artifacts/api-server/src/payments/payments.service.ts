import { Injectable } from '@nestjs/common';
import { PaymentMethod, PaymentStatus, SaleStatus } from '@prisma/client';
import { PrismaService } from '../database/prisma.service';
import { PaymentsRepository } from './payments.repository';
import { PosSessionsRepository } from '../pos-sessions/pos-sessions.repository';
import { LoggingService } from '../logging/logging.service';
import { EventsService } from '../events/events.service';
import {
  NotFoundException,
  ValidationException,
} from '../common/exceptions/business.exception';

@Injectable()
export class PaymentsService {
  constructor(
    private readonly paymentsRepository: PaymentsRepository,
    private readonly prisma: PrismaService,
    private readonly logger: LoggingService,
    private readonly eventsService: EventsService,
    private readonly posSessionsRepository: PosSessionsRepository,
  ) {}

  // ─── QUERIES ────────────────────────────────────────────────

  async findAll(params: {
    saleId?: string;
    posSessionId?: string;
    status?: PaymentStatus;
    paymentMethod?: PaymentMethod;
    page?: number;
    limit?: number;
  }) {
    return this.paymentsRepository.findAll(params);
  }

  async findById(id: string) {
    const payment = await this.paymentsRepository.findById(id);
    if (!payment) throw new NotFoundException('Payment', id);
    return payment;
  }

  // ─── CREATE PAYMENT ─────────────────────────────────────────

  /**
   * Create a new payment in PENDING status.
   *
   * Guards:
   *   - Sale must exist
   *   - Sale must be CONFIRMED — DRAFT sales are not yet inventory-committed;
   *     COMPLETED and CANCELLED sales are closed to new payments
   *   - amount must be > 0
   *   - posSessionId, if provided, must reference an OPEN session
   *
   * The `status` field is not exposed in CreatePaymentDto — all payments enter
   * the system as PENDING and transition via processPayment() or failPayment().
   */
  async createPayment(
    data: {
      saleId: string;
      paymentMethod: PaymentMethod;
      amount: number;
      posSessionId?: string;
      reference?: string;
      notes?: string;
    },
    userId?: string,
  ) {
    const sale = await this.prisma.sale.findUnique({ where: { id: data.saleId } });
    if (!sale) throw new NotFoundException('Sale', data.saleId);

    if (sale.status !== SaleStatus.CONFIRMED) {
      throw new ValidationException({
        saleId: `Payments can only be created for CONFIRMED sales (current: ${sale.status})`,
      });
    }

    if (data.amount <= 0) {
      throw new ValidationException({
        amount: 'Payment amount must be greater than zero',
      });
    }

    if (data.posSessionId) {
      const session = await this.posSessionsRepository.findById(data.posSessionId);
      if (!session) throw new NotFoundException('PosSession', data.posSessionId);
      if (session.status !== 'OPEN') {
        throw new ValidationException({
          posSessionId: `POS session is not OPEN (current: ${session.status})`,
        });
      }
    }

    const payment = await this.paymentsRepository.create({
      saleId:        data.saleId,
      paymentMethod: data.paymentMethod,
      amount:        data.amount,
      posSessionId:  data.posSessionId,
      reference:     data.reference,
      notes:         data.notes,
      status:        PaymentStatus.PENDING,
    });

    await this.prisma.auditLog.create({
      data: {
        action:     'CREATE',
        resource:   'payment',
        resourceId: payment.id,
        newData: {
          saleId:        data.saleId,
          paymentMethod: data.paymentMethod,
          amount:        data.amount,
          status:        PaymentStatus.PENDING,
        },
        userId: userId ?? null,
      },
    });

    this.eventsService.publish(
      this.eventsService.createEvent(
        'payment.created',
        'Payment',
        payment.id,
        {
          saleId:        data.saleId,
          paymentMethod: data.paymentMethod,
          amount:        data.amount,
          status:        PaymentStatus.PENDING,
        },
        { userId },
      ),
    );

    this.logger.log(
      `Payment created (PENDING): ${payment.id} — ${data.paymentMethod} ${data.amount} for sale ${data.saleId}`,
      'PaymentsService',
    );

    return payment;
  }

  // ─── PROCESS PAYMENT (PENDING → COMPLETED) ──────────────────

  /**
   * Settle a PENDING payment — transitions status to COMPLETED and stamps processedAt.
   *
   * State machine guard: only PENDING → COMPLETED is permitted.
   * All other current statuses (COMPLETED, FAILED) throw ValidationException.
   */
  async processPayment(id: string, userId?: string) {
    const payment = await this.paymentsRepository.findById(id);
    if (!payment) throw new NotFoundException('Payment', id);

    if (payment.status !== PaymentStatus.PENDING) {
      throw new ValidationException({
        status: `Only PENDING payments can be processed (current: ${payment.status})`,
      });
    }

    const updated = await this.paymentsRepository.updateStatus(id, PaymentStatus.COMPLETED);

    await this.prisma.auditLog.create({
      data: {
        action:     'PROCESS',
        resource:   'payment',
        resourceId: id,
        oldData:    { status: PaymentStatus.PENDING },
        newData:    { status: PaymentStatus.COMPLETED },
        userId:     userId ?? null,
      },
    });

    this.eventsService.publish(
      this.eventsService.createEvent(
        'payment.processed',
        'Payment',
        id,
        {
          saleId: payment.saleId,
          amount: Number(payment.amount),
          status: PaymentStatus.COMPLETED,
        },
        { userId },
      ),
    );

    this.logger.log(
      `Payment processed (COMPLETED): ${id} — ${Number(payment.amount)} for sale ${payment.saleId}`,
      'PaymentsService',
    );

    return updated;
  }

  // ─── FAIL PAYMENT (PENDING → FAILED) ────────────────────────

  /**
   * Mark a PENDING payment as FAILED — e.g. card declined, bank transfer rejected.
   *
   * State machine guard: only PENDING → FAILED is permitted.
   * processedAt is NOT stamped — the payment was never settled.
   */
  async failPayment(id: string, userId?: string) {
    const payment = await this.paymentsRepository.findById(id);
    if (!payment) throw new NotFoundException('Payment', id);

    if (payment.status !== PaymentStatus.PENDING) {
      throw new ValidationException({
        status: `Only PENDING payments can be failed (current: ${payment.status})`,
      });
    }

    const updated = await this.paymentsRepository.updateStatus(id, PaymentStatus.FAILED);

    await this.prisma.auditLog.create({
      data: {
        action:     'FAIL',
        resource:   'payment',
        resourceId: id,
        oldData:    { status: PaymentStatus.PENDING },
        newData:    { status: PaymentStatus.FAILED },
        userId:     userId ?? null,
      },
    });

    this.eventsService.publish(
      this.eventsService.createEvent(
        'payment.failed',
        'Payment',
        id,
        {
          saleId: payment.saleId,
          amount: Number(payment.amount),
          status: PaymentStatus.FAILED,
        },
        { userId },
      ),
    );

    this.logger.log(
      `Payment failed: ${id} — ${Number(payment.amount)} for sale ${payment.saleId}`,
      'PaymentsService',
    );

    return updated;
  }
}
