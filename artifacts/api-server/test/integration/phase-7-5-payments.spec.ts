/**
 * Phase 7.5 — Payments Integration Tests
 *
 * Covers:
 *   1. createPayment on CONFIRMED sale → PENDING, processedAt null
 *   2. createPayment on DRAFT sale → ValidationException
 *   3. createPayment on COMPLETED sale → ValidationException
 *   4. processPayment PENDING → COMPLETED, processedAt stamped (bug-fix regression)
 *   5. processPayment on COMPLETED payment → ValidationException (state machine)
 *   6. failPayment PENDING → FAILED, processedAt remains null
 *   7. failPayment on COMPLETED payment → ValidationException (state machine)
 *   8. Full payment completion flow — processPayment + completeSale end-to-end
 *
 * Strategy: PrismaClient directly (no NestJS module overhead).
 * PaymentsService and SalesService are instantiated manually with mocked
 * logger and events. Repositories are real instances backed by the test DB.
 * All test data prefixed with '75-' to avoid collision.
 */

import { PrismaClient, PaymentMethod, PaymentStatus, SaleStatus } from '@prisma/client';
import { PaymentsRepository } from '../../src/payments/payments.repository';
import { PaymentsService } from '../../src/payments/payments.service';
import { SalesRepository } from '../../src/sales/sales.repository';
import { SalesService } from '../../src/sales/sales.service';
import { CustomersRepository } from '../../src/customers/customers.repository';
import { PosSessionsRepository } from '../../src/pos-sessions/pos-sessions.repository';
import { InventoryRepository } from '../../src/inventory/inventory.repository';
import { LotsRepository } from '../../src/lots/lots.repository';

const PREFIX = '75-';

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

describe('Phase 7.5 — Payments', () => {
  let prisma: PrismaClient;
  let paymentsRepo: PaymentsRepository;
  let paymentsService: PaymentsService;
  let salesRepo: SalesRepository;
  let salesService: SalesService;

  let unitId: string;
  let locationId: string;
  let confirmedSaleId: string;
  let confirmedSaleTotalAmount: number;

  // ─── Helpers ────────────────────────────────────────────────────────────────

  async function createSaleDirect(status: SaleStatus, totalAmount: number): Promise<string> {
    const saleNumber = await salesRepo.generateSaleNumber();
    const sale = await prisma.sale.create({
      data: {
        saleNumber,
        unitId,
        sourceLocationId: locationId,
        userId:           'test-user-75',
        saleDate:         new Date(),
        status,
        subtotal:         totalAmount,
        taxAmount:        0,
        discountAmount:   0,
        totalAmount,
        ...(status === SaleStatus.COMPLETED ? { completedAt: new Date() } : {}),
      },
    });
    return sale.id;
  }

  async function createPendingPayment(
    saleId: string,
    amount: number,
  ) {
    return paymentsRepo.create({
      saleId,
      paymentMethod: PaymentMethod.CASH,
      amount,
      status: PaymentStatus.PENDING,
    });
  }

  // ─── Setup / Teardown ────────────────────────────────────────────────────────

  beforeAll(async () => {
    prisma        = new PrismaClient({ log: [] });
    paymentsRepo  = new PaymentsRepository(prisma as any);
    salesRepo     = new SalesRepository(prisma as any);

    paymentsService = new PaymentsService(
      paymentsRepo,
      prisma as any,
      mockLogger as any,
      mockEvents as any,
    );

    salesService = new SalesService(
      salesRepo,
      new CustomersRepository(prisma as any),
      paymentsRepo,
      new PosSessionsRepository(prisma as any),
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
      const priorSales = await prisma.sale.findMany({ where: { unitId: priorUnit.id } });
      for (const s of priorSales) {
        await prisma.payment.deleteMany({ where: { saleId: s.id } });
      }
      await prisma.sale.deleteMany({ where: { unitId: priorUnit.id } });
      await prisma.location.deleteMany({ where: { code: { startsWith: PREFIX } } });
      await prisma.unit.deleteMany({ where: { id: priorUnit.id } });
    }

    // ── Fixture: unit + location ─────────────────────────────────────────────
    const unit = await prisma.unit.create({
      data: { code: `${PREFIX}UNIT`, name: 'Phase 7.5 Test Unit', type: 'BRANCH', status: 'ACTIVE' },
    });
    unitId = unit.id;

    const location = await prisma.location.create({
      data: { code: `${PREFIX}LOC`, name: 'Phase 7.5 Test Location', unitId },
    });
    locationId = location.id;

    // ── Fixture: CONFIRMED sale used by tests 1, 4–7 ─────────────────────────
    confirmedSaleTotalAmount = 100.00;
    confirmedSaleId = await createSaleDirect(SaleStatus.CONFIRMED, confirmedSaleTotalAmount);
  });

  afterAll(async () => {
    const sales = await prisma.sale.findMany({ where: { unitId } });
    for (const s of sales) {
      await prisma.payment.deleteMany({ where: { saleId: s.id } }).catch(() => {});
    }
    await prisma.sale.deleteMany({ where: { unitId } }).catch(() => {});
    await prisma.location.deleteMany({ where: { code: { startsWith: PREFIX } } }).catch(() => {});
    await prisma.unit.deleteMany({ where: { id: unitId } }).catch(() => {});
    await prisma.$disconnect();
  });

  // ─── Test 1: createPayment on CONFIRMED sale ─────────────────────────────────

  it('createPayment on a CONFIRMED sale creates a PENDING payment with null processedAt', async () => {
    const payment = await paymentsService.createPayment({
      saleId:        confirmedSaleId,
      paymentMethod: PaymentMethod.CASH,
      amount:        50.00,
    });

    expect(payment.status).toBe(PaymentStatus.PENDING);
    expect(payment.processedAt).toBeNull();
    expect(payment.saleId).toBe(confirmedSaleId);
    expect(Number(payment.amount)).toBeCloseTo(50.00, 2);

    await prisma.payment.delete({ where: { id: payment.id } });
  });

  // ─── Test 2: createPayment on DRAFT sale → ValidationException ────────────────

  it('createPayment on a DRAFT sale throws ValidationException', async () => {
    const draftSaleId = await createSaleDirect(SaleStatus.DRAFT, 80.00);

    await expect(
      paymentsService.createPayment({
        saleId:        draftSaleId,
        paymentMethod: PaymentMethod.CASH,
        amount:        80.00,
      }),
    ).rejects.toMatchObject({
      details: expect.objectContaining({
        saleId: expect.stringContaining('CONFIRMED'),
      }),
    });

    await prisma.sale.delete({ where: { id: draftSaleId } });
  });

  // ─── Test 3: createPayment on COMPLETED sale → ValidationException ────────────

  it('createPayment on a COMPLETED sale throws ValidationException', async () => {
    const completedSaleId = await createSaleDirect(SaleStatus.COMPLETED, 80.00);

    await expect(
      paymentsService.createPayment({
        saleId:        completedSaleId,
        paymentMethod: PaymentMethod.CASH,
        amount:        80.00,
      }),
    ).rejects.toMatchObject({
      details: expect.objectContaining({
        saleId: expect.stringContaining('CONFIRMED'),
      }),
    });

    await prisma.sale.delete({ where: { id: completedSaleId } });
  });

  // ─── Test 4: processPayment PENDING → COMPLETED + processedAt stamped ─────────

  it('processPayment transitions PENDING → COMPLETED and stamps processedAt', async () => {
    const payment = await createPendingPayment(confirmedSaleId, 30.00);
    expect(payment.processedAt).toBeNull();

    const before = new Date();
    const updated = await paymentsService.processPayment(payment.id);
    const after = new Date();

    expect(updated.status).toBe(PaymentStatus.COMPLETED);
    expect(updated.processedAt).not.toBeNull();
    expect(updated.processedAt!.getTime()).toBeGreaterThanOrEqual(before.getTime());
    expect(updated.processedAt!.getTime()).toBeLessThanOrEqual(after.getTime());

    await prisma.payment.delete({ where: { id: payment.id } });
  });

  // ─── Test 5: processPayment on COMPLETED → ValidationException ─────────────────

  it('processPayment on a COMPLETED payment throws ValidationException (state machine guard)', async () => {
    const payment = await createPendingPayment(confirmedSaleId, 20.00);
    await paymentsRepo.updateStatus(payment.id, PaymentStatus.COMPLETED);

    await expect(paymentsService.processPayment(payment.id)).rejects.toMatchObject({
      details: expect.objectContaining({
        status: expect.stringContaining('PENDING'),
      }),
    });

    await prisma.payment.delete({ where: { id: payment.id } });
  });

  // ─── Test 6: failPayment PENDING → FAILED, processedAt remains null ───────────

  it('failPayment transitions PENDING → FAILED and leaves processedAt null', async () => {
    const payment = await createPendingPayment(confirmedSaleId, 25.00);

    const updated = await paymentsService.failPayment(payment.id);

    expect(updated.status).toBe(PaymentStatus.FAILED);
    expect(updated.processedAt).toBeNull();

    await prisma.payment.delete({ where: { id: payment.id } });
  });

  // ─── Test 7: failPayment on COMPLETED → ValidationException ────────────────────

  it('failPayment on a COMPLETED payment throws ValidationException (state machine guard)', async () => {
    const payment = await createPendingPayment(confirmedSaleId, 15.00);
    await paymentsRepo.updateStatus(payment.id, PaymentStatus.COMPLETED);

    await expect(paymentsService.failPayment(payment.id)).rejects.toMatchObject({
      details: expect.objectContaining({
        status: expect.stringContaining('PENDING'),
      }),
    });

    await prisma.payment.delete({ where: { id: payment.id } });
  });

  // ─── Test 8: Full payment completion flow ─────────────────────────────────────

  it(
    'full completion flow: createPayment → processPayment → completeSale sets sale to COMPLETED',
    async () => {
      // Step 1: Create a fresh CONFIRMED sale
      const saleTotal = 75.00;
      const saleId = await createSaleDirect(SaleStatus.CONFIRMED, saleTotal);

      // Step 2: Create a PENDING payment covering the full amount
      const payment = await paymentsService.createPayment({
        saleId,
        paymentMethod: PaymentMethod.CASH,
        amount:        saleTotal,
      });
      expect(payment.status).toBe(PaymentStatus.PENDING);

      // Step 3: Process the payment — PENDING → COMPLETED, processedAt stamped
      const processed = await paymentsService.processPayment(payment.id);
      expect(processed.status).toBe(PaymentStatus.COMPLETED);
      expect(processed.processedAt).not.toBeNull();

      // Step 4: Complete the sale — requires COMPLETED payments >= totalAmount
      const completedSale = await salesService.completeSale(saleId);

      // Step 5: Verify observable business outcomes
      expect(completedSale.status).toBe(SaleStatus.COMPLETED);
      expect(completedSale.completedAt).not.toBeNull();

      // Cleanup
      await prisma.payment.deleteMany({ where: { saleId } });
      await prisma.sale.delete({ where: { id: saleId } });
    },
  );
});
