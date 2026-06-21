/**
 * Phase 7.6 — POS Sessions Integration Tests
 *
 * Covers:
 *   1.  openSession on ACTIVE register with no existing session → OPEN, openingFloat set
 *   2.  openSession on non-existent register → NotFoundException
 *   3.  openSession on INACTIVE register → ValidationException (cashRegisterId)
 *   4.  openSession when register already has OPEN session → ConflictException
 *   5.  closeSession OPEN → CLOSED: status, closedAt stamped, closingFloat stored
 *   6.  closeSession returns correct reconciliation object (balanced)
 *   7.  closeSession where actualCash > expectedCash → overage > 0, shortage = 0
 *   8.  closeSession where actualCash < expectedCash → shortage > 0, overage = 0
 *   9.  closeSession on CLOSED session → ValidationException (terminal state)
 *   10. closeSession on FORCED_CLOSE session → ValidationException (terminal state)
 *   11. closeSession on non-existent session → NotFoundException
 *   12. forceClose OPEN → FORCED_CLOSE: status, closedAt stamped
 *   13. forceClose on CLOSED session → ValidationException (terminal state)
 *   14. forceClose on FORCED_CLOSE session → ValidationException (terminal state)
 *   15. DB uniqueness: after opening on register X, cannot open another on register X
 *   16. After closeSession, can open a NEW session on the same register
 *   17. Sale creation with CLOSED session posSessionId → ValidationException (regression)
 *   18. Payment creation with CLOSED session posSessionId → ValidationException (regression)
 *   19. Concurrent openSession × 2 on same register → exactly 1 succeeds, 1 throws
 *   20. Concurrent closeSession × 2 on same session → exactly 1 succeeds, 1 throws
 *   21. Full lifecycle: openSession → create CASH payment (COMPLETED) →
 *       closeSession → expectedCash = openingFloat + payment amount
 *   22. forceClose reconciliation: same computation as closeSession
 *
 * Strategy: real PrismaClient, real repositories, real services with mocked
 * logger and events. All test data prefixed with '76-' to avoid collision.
 */

import {
  PrismaClient,
  PaymentMethod,
  PaymentStatus,
  PosSessionStatus,
  SaleStatus,
  CashRegisterStatus,
} from '@prisma/client';
import { PosSessionsRepository } from '../../src/pos-sessions/pos-sessions.repository';
import { PosSessionsService } from '../../src/pos-sessions/pos-sessions.service';
import { CashRegistersRepository } from '../../src/cash-registers/cash-registers.repository';
import { PaymentsRepository } from '../../src/payments/payments.repository';
import { SalesRepository } from '../../src/sales/sales.repository';
import { SalesService } from '../../src/sales/sales.service';
import { PaymentsService } from '../../src/payments/payments.service';
import { CustomersRepository } from '../../src/customers/customers.repository';
import { InventoryRepository } from '../../src/inventory/inventory.repository';
import { LotsRepository } from '../../src/lots/lots.repository';

const PREFIX = '76-';

const mockLogger = {
  log:     jest.fn(),
  warn:    jest.fn(),
  error:   jest.fn(),
  debug:   jest.fn(),
  verbose: jest.fn(),
};
const mockEvents = {
  publish:     jest.fn(),
  createEvent: jest.fn(() => ({})),
};

describe('Phase 7.6 — POS Sessions', () => {
  let prisma: PrismaClient;
  let posSessionsRepo: PosSessionsRepository;
  let posSessionsService: PosSessionsService;
  let cashRegistersRepo: CashRegistersRepository;
  let paymentsRepo: PaymentsRepository;
  let paymentsService: PaymentsService;
  let salesRepo: SalesRepository;
  let salesService: SalesService;

  let unitId: string;
  let locationId: string;
  let activeRegisterId: string;
  let activeRegisterCode: string;

  // ─── Helpers ────────────────────────────────────────────────────────────────

  async function createRegister(code: string, status: CashRegisterStatus = CashRegisterStatus.ACTIVE) {
    const reg = await prisma.cashRegister.create({
      data: { code: `${PREFIX}${code}`, name: `Test Register ${code}`, unitId, status },
    });
    return reg;
  }

  async function openSession(registerId: string, openingFloat = 500.00) {
    return posSessionsService.openSession(
      { cashRegisterId: registerId, openingFloat },
      'test-user-76',
    );
  }

  async function closeSession(sessionId: string, closingFloat = 500.00) {
    return posSessionsService.closeSession(
      sessionId,
      { closingFloat },
      'test-user-76',
    );
  }

  async function createConfirmedSale(sessionId?: string) {
    const saleNumber = await salesRepo.generateSaleNumber();
    return prisma.sale.create({
      data: {
        saleNumber,
        unitId,
        sourceLocationId: locationId,
        userId:           'test-user-76',
        saleDate:         new Date(),
        status:           SaleStatus.CONFIRMED,
        subtotal:         100,
        taxAmount:        0,
        discountAmount:   0,
        totalAmount:      100,
        ...(sessionId ? { posSessionId: sessionId } : {}),
      },
    });
  }

  async function createCompletedCashPayment(saleId: string, sessionId: string, amount: number) {
    return paymentsRepo.create({
      saleId,
      posSessionId:  sessionId,
      paymentMethod: PaymentMethod.CASH,
      amount,
      status:        PaymentStatus.COMPLETED,
    });
  }

  // ─── Setup / Teardown ────────────────────────────────────────────────────────

  beforeAll(async () => {
    prisma            = new PrismaClient({ log: [] });
    posSessionsRepo   = new PosSessionsRepository(prisma as any);
    cashRegistersRepo = new CashRegistersRepository(prisma as any);
    paymentsRepo      = new PaymentsRepository(prisma as any);
    salesRepo         = new SalesRepository(prisma as any);

    posSessionsService = new PosSessionsService(
      posSessionsRepo,
      cashRegistersRepo,
      prisma as any,
      mockEvents as any,
      mockLogger as any,
    );

    paymentsService = new PaymentsService(
      paymentsRepo,
      prisma as any,
      mockLogger as any,
      mockEvents as any,
      posSessionsRepo,
    );

    salesService = new SalesService(
      salesRepo,
      new CustomersRepository(prisma as any),
      paymentsRepo,
      posSessionsRepo,
      new InventoryRepository(prisma as any),
      new LotsRepository(prisma as any),
      mockEvents as any,
      prisma as any,
      mockLogger as any,
    );

    await prisma.$connect();

    // ── Pre-cleanup (idempotent re-runs) ─────────────────────────────────────
    const priorUnit = await prisma.unit.findFirst({ where: { code: { startsWith: PREFIX } } });
    if (priorUnit) {
      const priorRegs = await prisma.cashRegister.findMany({ where: { unitId: priorUnit.id } });
      for (const reg of priorRegs) {
        const sessions = await prisma.posSession.findMany({ where: { cashRegisterId: reg.id } });
        for (const s of sessions) {
          await prisma.payment.deleteMany({ where: { posSessionId: s.id } });
          const sales = await prisma.sale.findMany({ where: { posSessionId: s.id } });
          for (const sl of sales) {
            await prisma.payment.deleteMany({ where: { saleId: sl.id } });
          }
          await prisma.sale.deleteMany({ where: { posSessionId: s.id } });
        }
        await prisma.posSession.deleteMany({ where: { cashRegisterId: reg.id } });
      }
      await prisma.location.deleteMany({ where: { code: { startsWith: PREFIX } } });
      await prisma.cashRegister.deleteMany({ where: { unitId: priorUnit.id } });
      await prisma.unit.delete({ where: { id: priorUnit.id } });
    }

    // ── Fixture: unit + location + primary ACTIVE register ───────────────────
    const unit = await prisma.unit.create({
      data: { code: `${PREFIX}UNIT`, name: 'Phase 7.6 Test Unit', type: 'BRANCH', status: 'ACTIVE' },
    });
    unitId = unit.id;

    const location = await prisma.location.create({
      data: { code: `${PREFIX}LOC`, name: 'Phase 7.6 Test Location', unitId },
    });
    locationId = location.id;

    const reg = await createRegister('REG-A');
    activeRegisterId  = reg.id;
    activeRegisterCode = reg.code;
  });

  afterAll(async () => {
    const regs = await prisma.cashRegister.findMany({ where: { unitId } });
    for (const reg of regs) {
      const sessions = await prisma.posSession.findMany({ where: { cashRegisterId: reg.id } });
      for (const s of sessions) {
        await prisma.payment.deleteMany({ where: { posSessionId: s.id } }).catch(() => {});
        const sales = await prisma.sale.findMany({ where: { posSessionId: s.id } });
        for (const sl of sales) {
          await prisma.payment.deleteMany({ where: { saleId: sl.id } }).catch(() => {});
        }
        await prisma.sale.deleteMany({ where: { posSessionId: s.id } }).catch(() => {});
      }
      await prisma.posSession.deleteMany({ where: { cashRegisterId: reg.id } }).catch(() => {});
    }
    await prisma.location.deleteMany({ where: { code: { startsWith: PREFIX } } }).catch(() => {});
    await prisma.cashRegister.deleteMany({ where: { unitId } }).catch(() => {});
    await prisma.unit.delete({ where: { id: unitId } }).catch(() => {});
    await prisma.$disconnect();
  });

  // ─── 1. openSession happy path ───────────────────────────────────────────────

  it('openSession on ACTIVE register creates an OPEN session with correct fields', async () => {
    const session = await openSession(activeRegisterId, 500.00);

    expect(session.status).toBe(PosSessionStatus.OPEN);
    expect(Number(session.openingFloat)).toBeCloseTo(500.00, 2);
    expect(session.closedAt).toBeNull();
    expect(session.closingFloat).toBeNull();
    expect(session.cashRegisterId).toBe(activeRegisterId);
    expect(session.sessionNumber).toMatch(/^SESS-\d{6}$/);

    // Cleanup — close so subsequent tests can re-open
    await closeSession(session.id, 500.00);
  });

  // ─── 2. openSession — register not found ────────────────────────────────────

  it('openSession on non-existent register throws NotFoundException', async () => {
    await expect(
      posSessionsService.openSession({
        cashRegisterId: '00000000-0000-0000-0000-000000000099',
        openingFloat:   100,
      }),
    ).rejects.toMatchObject({ message: expect.stringContaining('CashRegister') });
  });

  // ─── 3. openSession — INACTIVE register ─────────────────────────────────────

  it('openSession on INACTIVE register throws ValidationException (cashRegisterId)', async () => {
    const inactiveReg = await createRegister('REG-INACTIVE', CashRegisterStatus.INACTIVE);

    await expect(
      posSessionsService.openSession({
        cashRegisterId: inactiveReg.id,
        openingFloat:   100,
      }),
    ).rejects.toMatchObject({
      details: expect.objectContaining({
        cashRegisterId: expect.stringContaining('ACTIVE'),
      }),
    });

    await prisma.cashRegister.delete({ where: { id: inactiveReg.id } });
  });

  // ─── 4. openSession — register already has OPEN session ─────────────────────

  it('openSession when register already has OPEN session throws ConflictException', async () => {
    const session = await openSession(activeRegisterId);

    await expect(openSession(activeRegisterId)).rejects.toMatchObject({
      message: expect.stringContaining('already has an OPEN session'),
    });

    await closeSession(session.id, 500.00);
  });

  // ─── 5. closeSession — OPEN → CLOSED ────────────────────────────────────────

  it('closeSession transitions OPEN → CLOSED: status, closedAt stamped, closingFloat stored', async () => {
    const opened = await openSession(activeRegisterId);
    const before = new Date();

    const { session } = await closeSession(opened.id, 720.50);
    const after = new Date();

    expect(session.status).toBe(PosSessionStatus.CLOSED);
    expect(session.closedAt).not.toBeNull();
    expect(session.closedAt!.getTime()).toBeGreaterThanOrEqual(before.getTime());
    expect(session.closedAt!.getTime()).toBeLessThanOrEqual(after.getTime());
    expect(Number(session.closingFloat)).toBeCloseTo(720.50, 2);
  });

  // ─── 6. closeSession — balanced reconciliation ──────────────────────────────

  it('closeSession returns correct reconciliation when actualCash = expectedCash', async () => {
    const session = await openSession(activeRegisterId, 200.00);
    // No cash payments → expectedCash = openingFloat = 200.00
    const { reconciliation } = await closeSession(session.id, 200.00);

    expect(reconciliation.openingFloat).toBeCloseTo(200.00, 2);
    expect(reconciliation.expectedCash).toBeCloseTo(200.00, 2);
    expect(reconciliation.actualCash).toBeCloseTo(200.00, 2);
    expect(reconciliation.overage).toBeCloseTo(0, 4);
    expect(reconciliation.shortage).toBeCloseTo(0, 4);
  });

  // ─── 7. closeSession — overage ──────────────────────────────────────────────

  it('closeSession where actualCash > expectedCash → overage > 0, shortage = 0', async () => {
    const session = await openSession(activeRegisterId, 100.00);
    // No cash payments → expectedCash = 100.00; actualCash = 150.00
    const { reconciliation } = await closeSession(session.id, 150.00);

    expect(reconciliation.overage).toBeCloseTo(50.00, 2);
    expect(reconciliation.shortage).toBeCloseTo(0, 4);
  });

  // ─── 8. closeSession — shortage ─────────────────────────────────────────────

  it('closeSession where actualCash < expectedCash → shortage > 0, overage = 0', async () => {
    const session = await openSession(activeRegisterId, 100.00);
    // No cash payments → expectedCash = 100.00; actualCash = 80.00
    const { reconciliation } = await closeSession(session.id, 80.00);

    expect(reconciliation.shortage).toBeCloseTo(20.00, 2);
    expect(reconciliation.overage).toBeCloseTo(0, 4);
  });

  // ─── 9. closeSession — terminal: already CLOSED ─────────────────────────────

  it('closeSession on CLOSED session throws ValidationException (terminal state)', async () => {
    const session = await openSession(activeRegisterId);
    await closeSession(session.id, 500.00);

    await expect(closeSession(session.id, 500.00)).rejects.toMatchObject({
      details: expect.objectContaining({
        status: expect.stringContaining('CLOSED'),
      }),
    });
  });

  // ─── 10. closeSession — terminal: FORCED_CLOSE ──────────────────────────────

  it('closeSession on FORCED_CLOSE session throws ValidationException (terminal state)', async () => {
    const session = await openSession(activeRegisterId);
    await posSessionsService.forceClose(session.id, { closingFloat: 500.00 }, 'test-user-76');

    await expect(closeSession(session.id, 500.00)).rejects.toMatchObject({
      details: expect.objectContaining({
        status: expect.stringContaining('FORCED_CLOSE'),
      }),
    });
  });

  // ─── 11. closeSession — not found ───────────────────────────────────────────

  it('closeSession on non-existent session throws NotFoundException', async () => {
    await expect(closeSession('00000000-0000-0000-0000-000000000099', 500)).rejects.toMatchObject({
      message: expect.stringContaining('PosSession'),
    });
  });

  // ─── 12. forceClose — OPEN → FORCED_CLOSE ───────────────────────────────────

  it('forceClose transitions OPEN → FORCED_CLOSE: status and closedAt stamped', async () => {
    const session = await openSession(activeRegisterId);
    const before  = new Date();

    const { session: forced } = await posSessionsService.forceClose(
      session.id,
      { closingFloat: 500.00 },
      'test-user-76',
    );
    const after = new Date();

    expect(forced.status).toBe(PosSessionStatus.FORCED_CLOSE);
    expect(forced.closedAt).not.toBeNull();
    expect(forced.closedAt!.getTime()).toBeGreaterThanOrEqual(before.getTime());
    expect(forced.closedAt!.getTime()).toBeLessThanOrEqual(after.getTime());
  });

  // ─── 13. forceClose — terminal: already CLOSED ──────────────────────────────

  it('forceClose on CLOSED session throws ValidationException (terminal state)', async () => {
    const session = await openSession(activeRegisterId);
    await closeSession(session.id, 500.00);

    await expect(
      posSessionsService.forceClose(session.id, { closingFloat: 500.00 }),
    ).rejects.toMatchObject({
      details: expect.objectContaining({
        status: expect.stringContaining('CLOSED'),
      }),
    });
  });

  // ─── 14. forceClose — terminal: already FORCED_CLOSE ────────────────────────

  it('forceClose on FORCED_CLOSE session throws ValidationException (terminal state)', async () => {
    const session = await openSession(activeRegisterId);
    await posSessionsService.forceClose(session.id, { closingFloat: 500.00 });

    await expect(
      posSessionsService.forceClose(session.id, { closingFloat: 500.00 }),
    ).rejects.toMatchObject({
      details: expect.objectContaining({
        status: expect.stringContaining('FORCED_CLOSE'),
      }),
    });
  });

  // ─── 15. DB uniqueness: second open on same register blocked ────────────────

  it('DB uniqueness: second openSession on same register is blocked even without service guard', async () => {
    const session = await openSession(activeRegisterId);

    // Attempt to insert a second OPEN session directly via repository (bypassing service guard)
    // — should fail on the partial unique index
    const sessionNum = await posSessionsRepo.generateSessionNumber();
    await expect(
      posSessionsRepo.create({
        sessionNumber:  sessionNum,
        cashRegisterId: activeRegisterId,
        userId:         'test-user-76',
        openingFloat:   100,
      }),
    ).rejects.toThrow(); // Prisma P2002 unique constraint violation

    await closeSession(session.id, 500.00);
  });

  // ─── 16. Can re-open after close ────────────────────────────────────────────

  it('after closeSession, can open a NEW session on the same register', async () => {
    const first  = await openSession(activeRegisterId);
    await closeSession(first.id, 500.00);

    const second = await openSession(activeRegisterId);

    expect(second.status).toBe(PosSessionStatus.OPEN);
    expect(second.id).not.toBe(first.id);

    await closeSession(second.id, 500.00);
  });

  // ─── 17. Sale creation with CLOSED session → rejected (SalesService regression) ─

  it('creating a sale with a CLOSED posSessionId throws ValidationException', async () => {
    const session = await openSession(activeRegisterId);
    await closeSession(session.id, 500.00);

    await expect(
      salesService.createDraftSale({
        unitId,
        sourceLocationId: locationId,
        userId:           'test-user-76',
        posSessionId:     session.id,
      }),
    ).rejects.toMatchObject({
      details: expect.objectContaining({
        posSessionId: expect.stringContaining('OPEN'),
      }),
    });
  });

  // ─── 18. Payment creation with CLOSED session → rejected (PaymentsService regression) ─

  it('creating a payment with a CLOSED posSessionId throws ValidationException', async () => {
    const session = await openSession(activeRegisterId);
    await closeSession(session.id, 500.00);

    const saleNumber = await salesRepo.generateSaleNumber();
    const sale = await prisma.sale.create({
      data: {
        saleNumber,
        unitId,
        sourceLocationId: locationId,
        userId:           'test-user-76',
        saleDate:         new Date(),
        status:           SaleStatus.CONFIRMED,
        subtotal:         100,
        taxAmount:        0,
        discountAmount:   0,
        totalAmount:      100,
      },
    });

    await expect(
      paymentsService.createPayment({
        saleId:        sale.id,
        paymentMethod: PaymentMethod.CASH,
        amount:        100,
        posSessionId:  session.id,
      }),
    ).rejects.toMatchObject({
      details: expect.objectContaining({
        posSessionId: expect.stringContaining('OPEN'),
      }),
    });

    await prisma.sale.delete({ where: { id: sale.id } });
  });

  // ─── 19. Race condition: concurrent openSession × 2 ─────────────────────────

  it(
    'concurrent openSession × 2 on same register → exactly 1 succeeds, 1 throws ConflictException',
    async () => {
      const results = await Promise.allSettled([
        openSession(activeRegisterId),
        openSession(activeRegisterId),
      ]);

      const fulfilled = results.filter((r) => r.status === 'fulfilled');
      const rejected  = results.filter((r) => r.status === 'rejected');

      expect(fulfilled).toHaveLength(1);
      expect(rejected).toHaveLength(1);

      // Close the successful session
      const winner = (fulfilled[0] as PromiseFulfilledResult<any>).value;
      await closeSession(winner.id, 500.00);
    },
    30_000,
  );

  // ─── 20. Race condition: concurrent closeSession × 2 ────────────────────────

  it(
    'concurrent closeSession × 2 on same session → exactly 1 succeeds, 1 throws ValidationException',
    async () => {
      const session = await openSession(activeRegisterId);

      const results = await Promise.allSettled([
        closeSession(session.id, 500.00),
        closeSession(session.id, 500.00),
      ]);

      const fulfilled = results.filter((r) => r.status === 'fulfilled');
      const rejected  = results.filter((r) => r.status === 'rejected');

      expect(fulfilled).toHaveLength(1);
      expect(rejected).toHaveLength(1);
    },
    30_000,
  );

  // ─── 21. Full lifecycle with CASH payment reconciliation ─────────────────────

  it(
    'full lifecycle: openSession → COMPLETED CASH payment → closeSession → ' +
      'expectedCash = openingFloat + cashPayment',
    async () => {
      const openingFloat   = 200.00;
      const cashPaymentAmt = 150.00;
      const expectedCash   = openingFloat + cashPaymentAmt;

      // Step 1: Open session
      const session = await openSession(activeRegisterId, openingFloat);

      // Step 2: Create a CONFIRMED sale and a COMPLETED CASH payment linked to this session
      const sale = await createConfirmedSale(session.id);
      await createCompletedCashPayment(sale.id, session.id, cashPaymentAmt);

      // Step 3: Close session with exact cash
      const { reconciliation } = await closeSession(session.id, expectedCash);

      expect(reconciliation.openingFloat).toBeCloseTo(openingFloat, 2);
      expect(reconciliation.expectedCash).toBeCloseTo(expectedCash, 2);
      expect(reconciliation.actualCash).toBeCloseTo(expectedCash, 2);
      expect(reconciliation.overage).toBeCloseTo(0, 4);
      expect(reconciliation.shortage).toBeCloseTo(0, 4);

      // Cleanup
      await prisma.payment.deleteMany({ where: { saleId: sale.id } });
      await prisma.sale.delete({ where: { id: sale.id } });
    },
  );

  // ─── 22. forceClose reconciliation matches closeSession ─────────────────────

  it('forceClose reconciliation is computed identically to closeSession', async () => {
    const openingFloat   = 300.00;
    const cashPaymentAmt = 80.00;
    const closingFloat   = 400.00;
    const expectedCash   = openingFloat + cashPaymentAmt;

    const session = await openSession(activeRegisterId, openingFloat);
    const sale    = await createConfirmedSale(session.id);
    await createCompletedCashPayment(sale.id, session.id, cashPaymentAmt);

    const { reconciliation } = await posSessionsService.forceClose(
      session.id,
      { closingFloat },
      'test-user-76',
    );

    expect(reconciliation.expectedCash).toBeCloseTo(expectedCash, 2);
    expect(reconciliation.actualCash).toBeCloseTo(closingFloat, 2);
    expect(reconciliation.overage).toBeCloseTo(closingFloat - expectedCash, 2);
    expect(reconciliation.shortage).toBeCloseTo(0, 4);

    // Cleanup
    await prisma.payment.deleteMany({ where: { saleId: sale.id } });
    await prisma.sale.delete({ where: { id: sale.id } });
  });
});
