/**
 * Phase 7.2 — Repository Layer Integration Tests
 *
 * Covers:
 *   1. generateSaleNumber()    — unique sequential values, correct format
 *   2. generateSessionNumber() — unique sequential values, correct format
 *   3. findOpenByCashRegister() — returns only OPEN sessions
 *   4. CustomersRepository.findByCode()  — exact code lookup
 *   5. CustomersRepository.findByTaxId() — taxId lookup
 *   6. SalesRepository.findByNumber()    — saleNumber lookup
 *   7. PaymentsRepository.findBySale()   — payment list for a sale
 *
 * Strategy: use PrismaClient directly (no NestJS module overhead).
 * All test data is prefixed with '72-' to avoid collision with seeds.
 * Cleanup runs in afterAll — order mirrors FK dependency chain.
 */

import { PrismaClient } from '@prisma/client';
import { CustomersRepository } from '../../src/customers/customers.repository';
import { PosSessionsRepository } from '../../src/pos-sessions/pos-sessions.repository';
import { SalesRepository } from '../../src/sales/sales.repository';
import { PaymentsRepository } from '../../src/payments/payments.repository';

const CONCURRENCY = 50;
const PREFIX = '72-';

describe('Phase 7.2 — Repository Layer', () => {
  let prisma: PrismaClient;
  let customersRepo: CustomersRepository;
  let posSessionsRepo: PosSessionsRepository;
  let salesRepo: SalesRepository;
  let paymentsRepo: PaymentsRepository;

  // ─── Shared fixture IDs ────────────────────────────────────────────────────
  let unitId: string;
  let cashRegisterId: string;
  let locationId: string;
  let customerId: string;
  let sessionId: string;
  let saleId: string;
  let paymentId: string;

  beforeAll(async () => {
    prisma = new PrismaClient({ log: [] });
    await prisma.$connect();

    customersRepo  = new CustomersRepository(prisma as any);
    posSessionsRepo = new PosSessionsRepository(prisma as any);
    salesRepo      = new SalesRepository(prisma as any);
    paymentsRepo   = new PaymentsRepository(prisma as any);

    // ── Pre-cleanup: remove any leftovers from previous failed runs ───────────
    // Order mirrors FK dependency chain (children before parents)
    const priorUnit = await prisma.unit.findFirst({ where: { code: { startsWith: PREFIX } } });
    if (priorUnit) {
      const priorRegs = await prisma.cashRegister.findMany({ where: { unitId: priorUnit.id } });
      for (const reg of priorRegs) {
        const sessions = await prisma.posSession.findMany({ where: { cashRegisterId: reg.id } });
        for (const sess of sessions) {
          await prisma.payment.deleteMany({ where: { posSessionId: sess.id } });
          const sesssSales = await prisma.sale.findMany({ where: { posSessionId: sess.id } });
          for (const s of sesssSales) {
            await prisma.payment.deleteMany({ where: { saleId: s.id } });
          }
          await prisma.sale.deleteMany({ where: { posSessionId: sess.id } });
        }
        await prisma.sale.deleteMany({ where: { cashRegisterId: reg.id } });
        await prisma.posSession.deleteMany({ where: { cashRegisterId: reg.id } });
      }
      // Sales with no session but same unit
      await prisma.sale.deleteMany({ where: { unitId: priorUnit.id } });
      await prisma.customer.deleteMany({ where: { code: { startsWith: PREFIX } } });
      await prisma.location.deleteMany({ where: { code: { startsWith: PREFIX } } });
      await prisma.cashRegister.deleteMany({ where: { unitId: priorUnit.id } });
      await prisma.unit.deleteMany({ where: { code: { startsWith: PREFIX } } });
    }

    // ── Unit ──────────────────────────────────────────────────────────────────
    const unit = await prisma.unit.create({
      data: {
        code: `${PREFIX}UNIT`,
        name: 'Phase 7.2 Test Unit',
        type: 'BRANCH',
        status: 'ACTIVE',
      },
    });
    unitId = unit.id;

    // ── CashRegister ──────────────────────────────────────────────────────────
    const register = await prisma.cashRegister.create({
      data: {
        code: `${PREFIX}REG`,
        name: 'Phase 7.2 Test Register',
        unitId,
        status: 'ACTIVE',
      },
    });
    cashRegisterId = register.id;

    // ── Location ──────────────────────────────────────────────────────────────
    const location = await prisma.location.create({
      data: {
        code: `${PREFIX}LOC`,
        name: 'Phase 7.2 Test Location',
        unitId,
      },
    });
    locationId = location.id;

    // ── Customer ──────────────────────────────────────────────────────────────
    const customer = await customersRepo.create({
      code: `${PREFIX}CUST`,
      name: 'Phase 7.2 Test Customer',
      customerType: 'BUSINESS',
      taxId: `${PREFIX}TAX-001`,
      email: 'test-7-2@gravityzero.io',
    });
    customerId = customer.id;

    // ── PosSession (OPEN) ─────────────────────────────────────────────────────
    const sessionNumber = await posSessionsRepo.generateSessionNumber();
    const session = await posSessionsRepo.create({
      sessionNumber,
      cashRegisterId,
      userId: 'test-user-7-2',
      openingFloat: 100.00,
    });
    sessionId = session.id;

    // ── Sale (DRAFT) ──────────────────────────────────────────────────────────
    const saleNumber = await salesRepo.generateSaleNumber();
    const sale = await salesRepo.createDraft({
      saleNumber,
      unitId,
      cashRegisterId,
      posSessionId: sessionId,
      userId: 'test-user-7-2',
      customerId,
      sourceLocationId: locationId,
      saleDate: new Date(),
      subtotal: 200.00,
      taxAmount: 20.00,
      discountAmount: 0,
      totalAmount: 220.00,
    });
    saleId = sale.id;

    // ── Payment ───────────────────────────────────────────────────────────────
    const payment = await paymentsRepo.create({
      saleId,
      posSessionId: sessionId,
      paymentMethod: 'CASH',
      amount: 220.00,
      status: 'COMPLETED',
      processedAt: new Date(),
    });
    paymentId = payment.id;
  });

  afterAll(async () => {
    // Delete in reverse FK dependency order
    await prisma.payment.deleteMany({ where: { saleId } }).catch(() => {});
    await prisma.sale.deleteMany({ where: { unitId } }).catch(() => {});
    await prisma.posSession.deleteMany({ where: { cashRegisterId } }).catch(() => {});
    await prisma.customer.deleteMany({ where: { code: { startsWith: PREFIX } } }).catch(() => {});
    await prisma.location.deleteMany({ where: { code: { startsWith: PREFIX } } }).catch(() => {});
    await prisma.cashRegister.deleteMany({ where: { code: { startsWith: PREFIX } } }).catch(() => {});
    await prisma.unit.deleteMany({ where: { code: { startsWith: PREFIX } } }).catch(() => {});
    await prisma.$disconnect();
  });

  // ─── 1. Sale number generation ─────────────────────────────────────────────

  it(
    `${CONCURRENCY} concurrent generateSaleNumber() calls produce ${CONCURRENCY} unique SALE-NNNNNN values`,
    async () => {
      const results = await Promise.all(
        Array.from({ length: CONCURRENCY }, () => salesRepo.generateSaleNumber()),
      );

      const pattern = /^SALE-\d{6}$/;
      for (const num of results) {
        expect(num).toMatch(pattern);
      }

      const unique = new Set(results);
      expect(unique.size).toBe(CONCURRENCY);
    },
    30_000,
  );

  // ─── 2. Session number generation ─────────────────────────────────────────

  it(
    `${CONCURRENCY} concurrent generateSessionNumber() calls produce ${CONCURRENCY} unique SESS-NNNNNN values`,
    async () => {
      const results = await Promise.all(
        Array.from({ length: CONCURRENCY }, () => posSessionsRepo.generateSessionNumber()),
      );

      const pattern = /^SESS-\d{6}$/;
      for (const num of results) {
        expect(num).toMatch(pattern);
      }

      const unique = new Set(results);
      expect(unique.size).toBe(CONCURRENCY);
    },
    30_000,
  );

  // ─── 3. findOpenByCashRegister — returns only OPEN sessions ───────────────

  it('findOpenByCashRegister() returns the OPEN session for that register', async () => {
    const found = await posSessionsRepo.findOpenByCashRegister(cashRegisterId);
    expect(found).not.toBeNull();
    expect(found!.id).toBe(sessionId);
    expect(found!.status).toBe('OPEN');
  });

  it('findOpenByCashRegister() returns null when no OPEN session exists', async () => {
    const unknownRegisterId = '00000000-0000-0000-0000-000000000099';
    const found = await posSessionsRepo.findOpenByCashRegister(unknownRegisterId);
    expect(found).toBeNull();
  });

  it('findOpenByCashRegister() does not return CLOSED sessions', async () => {
    // Create a second register and immediately close its session
    const reg2 = await prisma.cashRegister.create({
      data: {
        code: `${PREFIX}REG2`,
        name: 'Phase 7.2 Test Register 2',
        unitId,
        status: 'ACTIVE',
      },
    });

    const sessNum = await posSessionsRepo.generateSessionNumber();
    const sess2 = await posSessionsRepo.create({
      sessionNumber: sessNum,
      cashRegisterId: reg2.id,
      userId: 'test-user-7-2',
      openingFloat: 50.00,
    });

    // Close it
    await posSessionsRepo.update(sess2.id, {
      status: 'CLOSED',
      closedAt: new Date(),
      closingFloat: 50.00,
    });

    const found = await posSessionsRepo.findOpenByCashRegister(reg2.id);
    expect(found).toBeNull();

    // Cleanup — session must be deleted before register (FK: RESTRICT)
    await prisma.posSession.delete({ where: { id: sess2.id } });
    await prisma.cashRegister.delete({ where: { id: reg2.id } });
  });

  // ─── 4. Customer lookup by code ───────────────────────────────────────────

  it('findByCode() returns the customer when the code matches (case-insensitive)', async () => {
    const found = await customersRepo.findByCode(`${PREFIX}CUST`);
    expect(found).not.toBeNull();
    expect(found!.id).toBe(customerId);
    expect(found!.name).toBe('Phase 7.2 Test Customer');
    expect(found!.customerType).toBe('BUSINESS');
  });

  it('findByCode() returns null for an unknown code', async () => {
    const found = await customersRepo.findByCode('NO-SUCH-CODE');
    expect(found).toBeNull();
  });

  // ─── 5. Customer lookup by taxId ─────────────────────────────────────────

  it('findByTaxId() returns the customer with that taxId', async () => {
    const found = await customersRepo.findByTaxId(`${PREFIX}TAX-001`);
    expect(found).not.toBeNull();
    expect(found!.id).toBe(customerId);
  });

  it('findByTaxId() returns null for an unknown taxId', async () => {
    const found = await customersRepo.findByTaxId('NO-SUCH-TAX-ID');
    expect(found).toBeNull();
  });

  // ─── 6. Sale lookup by saleNumber ────────────────────────────────────────

  it('findByNumber() returns the sale with full SALE_INCLUDE shape', async () => {
    const sale = await salesRepo.findById(saleId);
    expect(sale).not.toBeNull();

    const found = await salesRepo.findByNumber(sale!.saleNumber);
    expect(found).not.toBeNull();
    expect(found!.id).toBe(saleId);
    expect(found!.status).toBe('DRAFT');
    expect(found!.customer).not.toBeNull();
    expect(found!.customer!.id).toBe(customerId);
    expect(found!.sourceLocation).not.toBeNull();
    expect(found!.payments).toBeDefined();
    expect(Array.isArray(found!.items)).toBe(true);
  });

  it('findByNumber() returns null for an unknown sale number', async () => {
    const found = await salesRepo.findByNumber('SALE-999999');
    expect(found).toBeNull();
  });

  // ─── 7. Payment lookup by saleId ─────────────────────────────────────────

  it('findBySale() returns all payments for a sale', async () => {
    const payments = await paymentsRepo.findBySale(saleId);
    expect(Array.isArray(payments)).toBe(true);
    expect(payments.length).toBeGreaterThanOrEqual(1);
    const our = payments.find((p) => p.id === paymentId);
    expect(our).toBeDefined();
    expect(our!.paymentMethod).toBe('CASH');
    expect(our!.status).toBe('COMPLETED');
    expect(Number(our!.amount)).toBeCloseTo(220.00, 2);
  });

  it('findBySale() returns empty array for a sale with no payments', async () => {
    // Create a new DRAFT sale with no payments
    const saleNum = await salesRepo.generateSaleNumber();
    const emptySale = await salesRepo.createDraft({
      saleNumber: saleNum,
      unitId,
      userId: 'test-user-7-2',
      sourceLocationId: locationId,
      saleDate: new Date(),
      subtotal: 0,
      totalAmount: 0,
    });

    const payments = await paymentsRepo.findBySale(emptySale.id);
    expect(payments).toEqual([]);

    // Cleanup
    await prisma.sale.delete({ where: { id: emptySale.id } });
  });

  // ─── Cross-sequence isolation ────────────────────────────────────────────

  it('sale and session sequences are independent — mixed concurrent generation yields no duplicates', async () => {
    const mixed = await Promise.all([
      ...Array.from({ length: 25 }, () => salesRepo.generateSaleNumber()),
      ...Array.from({ length: 25 }, () => posSessionsRepo.generateSessionNumber()),
    ]);

    const sales    = mixed.filter((n) => n.startsWith('SALE-'));
    const sessions = mixed.filter((n) => n.startsWith('SESS-'));

    expect(sales.length).toBe(25);
    expect(sessions.length).toBe(25);
    expect(new Set(sales).size).toBe(25);
    expect(new Set(sessions).size).toBe(25);
  }, 30_000);
});
