import { Injectable } from '@nestjs/common';
import { Prisma, PosSessionStatus, CashRegisterStatus } from '@prisma/client';
import { PosSessionsRepository } from './pos-sessions.repository';
import { CashRegistersRepository } from '../cash-registers/cash-registers.repository';
import { PrismaService } from '../database/prisma.service';
import { EventsService } from '../events/events.service';
import { LoggingService } from '../logging/logging.service';
import {
  NotFoundException,
  ValidationException,
  ConflictException,
} from '../common/exceptions/business.exception';
import { OpenPosSessionDto } from './dto/open-pos-session.dto';
import { ClosePosSessionDto } from './dto/close-pos-session.dto';
import { QueryPosSessionDto } from './dto/query-pos-session.dto';

@Injectable()
export class PosSessionsService {
  constructor(
    private readonly posSessionsRepository: PosSessionsRepository,
    private readonly cashRegistersRepository: CashRegistersRepository,
    private readonly prisma: PrismaService,
    private readonly eventsService: EventsService,
    private readonly logger: LoggingService,
  ) {}

  // ─── QUERIES ────────────────────────────────────────────────

  async findAll(params: QueryPosSessionDto) {
    return this.posSessionsRepository.findAll(params);
  }

  async findById(id: string) {
    const session = await this.posSessionsRepository.findById(id);
    if (!session) throw new NotFoundException('PosSession', id);
    return session;
  }

  async findOpenByRegister(cashRegisterId: string) {
    return this.posSessionsRepository.findOpenByCashRegister(cashRegisterId);
  }

  // ─── OPEN SESSION ────────────────────────────────────────────

  /**
   * Open a new POS session on an ACTIVE cash register.
   *
   * Guards:
   *   - Register must exist
   *   - Register must be ACTIVE
   *   - Register must not already have an OPEN session
   *
   * Concurrency:
   *   Pre-flight checks run outside the transaction for fast failure with no
   *   lock held. The transaction acquires an exclusive row lock (SELECT FOR UPDATE)
   *   on the cash register before re-checking for an existing OPEN session.
   *   The database partial unique index (pos_sessions_one_open_per_register)
   *   provides a final safety net.
   *
   * Session number generation:
   *   generateSessionNumber() is called inside the transaction after the concurrency
   *   guard. PostgreSQL sequences are NON-TRANSACTIONAL — a consumed nextval() is
   *   never rolled back even if the transaction aborts. Sequence gaps are acceptable
   *   and expected. Session numbers are not required to be gapless.
   */
  async openSession(dto: OpenPosSessionDto, userId?: string) {
    // ── Pre-flight (no lock held — fast fail) ─────────────────────────────────
    const register = await this.cashRegistersRepository.findById(dto.cashRegisterId);
    if (!register) throw new NotFoundException('CashRegister', dto.cashRegisterId);

    if (register.status !== CashRegisterStatus.ACTIVE) {
      throw new ValidationException({
        cashRegisterId: `Cash register is not ACTIVE (current: ${register.status})`,
      });
    }

    // ── Atomic transaction ─────────────────────────────────────────────────────
    const session = await this.prisma.$transaction(
      async (tx) => {
        // Exclusive row lock on the register — serialises concurrent openSession calls
        await tx.$executeRaw`SELECT id FROM cash_registers WHERE id::text = ${dto.cashRegisterId} FOR UPDATE`;

        // Re-check for an existing OPEN session inside the lock
        const existing = await this.posSessionsRepository.findOpenByCashRegister(
          dto.cashRegisterId,
          tx,
        );
        if (existing) {
          throw new ConflictException(
            `Cash register already has an OPEN session (${existing.sessionNumber})`,
          );
        }

        // Generate session number (non-transactional sequence — gaps are acceptable)
        const sessionNumber = await this.posSessionsRepository.generateSessionNumber();

        // Create the session
        const created = await this.posSessionsRepository.create(
          {
            sessionNumber,
            cashRegisterId: dto.cashRegisterId,
            userId:         userId ?? 'system',
            openingFloat:   dto.openingFloat,
            notes:          dto.notes,
          },
          tx,
        );

        // Audit log inside the transaction
        await tx.auditLog.create({
          data: {
            action:     'OPEN',
            resource:   'pos_session',
            resourceId: created.id,
            newData: {
              sessionNumber:  created.sessionNumber,
              cashRegisterId: dto.cashRegisterId,
              openingFloat:   dto.openingFloat,
              status:         PosSessionStatus.OPEN,
            },
            userId: userId ?? null,
          },
        });

        return created;
      },
      { maxWait: 5000, timeout: 10000 },
    );

    // ── Post-commit: events and logging ───────────────────────────────────────
    this.eventsService.publish(
      this.eventsService.createEvent(
        'session.opened',
        'PosSession',
        session.id,
        {
          sessionNumber:  session.sessionNumber,
          cashRegisterId: dto.cashRegisterId,
          openingFloat:   dto.openingFloat,
        },
        { userId },
      ),
    );

    this.logger.log(
      `POS session opened: ${session.sessionNumber} on register ${register.code}`,
      'PosSessionsService',
    );

    return session;
  }

  // ─── CLOSE SESSION (OPEN → CLOSED) ───────────────────────────

  /**
   * Close an OPEN POS session and compute cash reconciliation.
   *
   * State machine guard: only OPEN → CLOSED is permitted.
   * All other current statuses throw ValidationException.
   *
   * Reconciliation (computed — no schema migration required):
   *   expectedCash = openingFloat + SUM(COMPLETED CASH payments for this session)
   *   actualCash   = closingFloat
   *   overage      = max(actualCash - expectedCash, 0)
   *   shortage     = max(expectedCash - actualCash, 0)
   *
   * All financial arithmetic uses Prisma.Decimal (no JavaScript floating-point).
   */
  async closeSession(id: string, dto: ClosePosSessionDto, userId?: string) {
    return this._terminateSession(id, dto, PosSessionStatus.CLOSED, userId);
  }

  // ─── FORCE CLOSE (OPEN → FORCED_CLOSE) ───────────────────────

  /**
   * Administratively force-close an OPEN POS session.
   *
   * closingFloat is REQUIRED — administrative force-close still requires
   * physical cash counting and reconciliation. The system must never create
   * a FORCED_CLOSE session without a closingFloat value.
   *
   * State machine guard: only OPEN → FORCED_CLOSE is permitted.
   */
  async forceClose(id: string, dto: ClosePosSessionDto, userId?: string) {
    return this._terminateSession(id, dto, PosSessionStatus.FORCED_CLOSE, userId);
  }

  // ─── SHARED TERMINATION LOGIC ────────────────────────────────

  private async _terminateSession(
    id: string,
    dto: ClosePosSessionDto,
    targetStatus: PosSessionStatus.CLOSED | PosSessionStatus.FORCED_CLOSE,
    userId?: string,
  ) {
    const isForceClose = targetStatus === PosSessionStatus.FORCED_CLOSE;
    const action       = isForceClose ? 'FORCE_CLOSE' : 'CLOSE';
    const eventName    = isForceClose ? 'session.force_closed' : 'session.closed';
    const logVerb      = isForceClose ? 'force-closed' : 'closed';
    const errorVerb    = isForceClose ? 'force-closed' : 'closed';

    // ── Pre-flight (no lock held — fast fail) ─────────────────────────────────
    const sessionPrecheck = await this.posSessionsRepository.findById(id);
    if (!sessionPrecheck) throw new NotFoundException('PosSession', id);

    if (sessionPrecheck.status !== PosSessionStatus.OPEN) {
      throw new ValidationException({
        status: `Only OPEN sessions can be ${errorVerb} (current: ${sessionPrecheck.status})`,
      });
    }

    // ── Atomic transaction ─────────────────────────────────────────────────────
    const { updated, expectedCash, actualCash, overage, shortage } =
      await this.prisma.$transaction(
        async (tx) => {
          // Exclusive row lock on the session — serialises concurrent close calls
          await tx.$executeRaw`SELECT id FROM pos_sessions WHERE id::text = ${id} FOR UPDATE`;

          // Re-read after lock (concurrent close guard)
          const session = await this.posSessionsRepository.findById(id, tx);
          if (!session) throw new NotFoundException('PosSession', id);

          if (session.status !== PosSessionStatus.OPEN) {
            throw new ValidationException({
              status:
                `Session is no longer OPEN (concurrent update detected): ${session.status}`,
            });
          }

          // ── Reconciliation — Decimal arithmetic only (no JS floating-point) ──
          const cashPayments =
            await this.posSessionsRepository.findCompletedCashPaymentsBySession(id, tx);

          const completedCashTotal = cashPayments.reduce(
            (acc, p) => acc.plus(new Prisma.Decimal(p.amount)),
            new Prisma.Decimal(0),
          );

          const expectedCashDec = new Prisma.Decimal(session.openingFloat).plus(
            completedCashTotal,
          );
          const actualCashDec = new Prisma.Decimal(dto.closingFloat);
          const diff          = actualCashDec.minus(expectedCashDec);
          const overageDec    = diff.greaterThan(0) ? diff : new Prisma.Decimal(0);
          const shortageDec   = diff.lessThan(0) ? diff.abs() : new Prisma.Decimal(0);

          // ── Update session ─────────────────────────────────────────────────
          const updated = await this.posSessionsRepository.update(
            id,
            {
              status:       targetStatus,
              closedAt:     new Date(),
              closingFloat: dto.closingFloat,
              notes:        dto.notes ?? null,
            },
            tx,
          );

          // ── Audit log inside the transaction ──────────────────────────────
          await tx.auditLog.create({
            data: {
              action,
              resource:   'pos_session',
              resourceId: id,
              oldData:    { status: PosSessionStatus.OPEN },
              newData: {
                status:       targetStatus,
                closingFloat: dto.closingFloat,
                closedAt:     new Date().toISOString(),
                expectedCash: expectedCashDec.toNumber(),
                actualCash:   actualCashDec.toNumber(),
                overage:      overageDec.toNumber(),
                shortage:     shortageDec.toNumber(),
              },
              userId: userId ?? null,
            },
          });

          return {
            updated,
            expectedCash: expectedCashDec,
            actualCash:   actualCashDec,
            overage:      overageDec,
            shortage:     shortageDec,
          };
        },
        { maxWait: 5000, timeout: 10000 },
      );

    // ── Post-commit: events and logging ───────────────────────────────────────
    this.eventsService.publish(
      this.eventsService.createEvent(
        eventName,
        'PosSession',
        id,
        {
          sessionNumber:  sessionPrecheck.sessionNumber,
          cashRegisterId: sessionPrecheck.cashRegisterId,
          openingFloat:   Number(sessionPrecheck.openingFloat),
          closingFloat:   dto.closingFloat,
          expectedCash:   expectedCash.toNumber(),
          actualCash:     actualCash.toNumber(),
          overage:        overage.toNumber(),
          shortage:       shortage.toNumber(),
        },
        { userId },
      ),
    );

    this.logger.log(
      `POS session ${logVerb}: ${sessionPrecheck.sessionNumber} — ` +
        `expected: ${expectedCash.toFixed(4)}, actual: ${actualCash.toFixed(4)}, ` +
        `overage: ${overage.toFixed(4)}, shortage: ${shortage.toFixed(4)}`,
      'PosSessionsService',
    );

    // Return session + computed reconciliation summary (Number for HTTP serialization)
    return {
      session: updated,
      reconciliation: {
        openingFloat: Number(sessionPrecheck.openingFloat),
        expectedCash: expectedCash.toNumber(),
        actualCash:   actualCash.toNumber(),
        overage:      overage.toNumber(),
        shortage:     shortage.toNumber(),
      },
    };
  }
}
