/**
 * Phase 6.6 — Document Number Concurrency Tests
 *
 * Proves that purchase and transfer number generation is concurrency-safe.
 * 100 simultaneous calls must yield 100 distinct numbers with zero duplicates.
 *
 * Strategy: use PrismaClient directly (no NestJS module overhead) to call
 * generatePurchaseNumber / generateTransferNumber concurrently via Promise.all.
 * Each invocation issues SELECT nextval('...') — a single atomic DB operation.
 */

import { PrismaClient } from '@prisma/client';
import { PurchasesRepository } from '../../src/purchases/purchases.repository';
import { TransfersRepository } from '../../src/transfers/transfers.repository';

const CONCURRENCY = 100;

describe('Document Number Concurrency (Phase 6.6)', () => {
  let prisma: PrismaClient;
  let purchasesRepo: PurchasesRepository;
  let transfersRepo: TransfersRepository;

  beforeAll(async () => {
    prisma = new PrismaClient({
      log: [],   // silence query logs during concurrency test
    });
    await prisma.$connect();

    // Cast: PrismaService extends PrismaClient; only $queryRaw is used by both generators.
    purchasesRepo = new PurchasesRepository(prisma as any);
    transfersRepo = new TransfersRepository(prisma as any);
  });

  afterAll(async () => {
    await prisma.$disconnect();
  });

  // ─── Purchase numbers ──────────────────────────────────────────────────────

  it(
    `${CONCURRENCY} concurrent purchase-number requests produce ${CONCURRENCY} unique numbers`,
    async () => {
      const results = await Promise.all(
        Array.from({ length: CONCURRENCY }, () => purchasesRepo.generatePurchaseNumber()),
      );

      // Every result must match the expected format
      const year = new Date().getFullYear();
      const pattern = new RegExp(`^PO-${year}-\\d{5}$`);
      for (const num of results) {
        expect(num).toMatch(pattern);
      }

      // Zero duplicates — the sequence guarantees strict uniqueness
      const unique = new Set(results);
      expect(unique.size).toBe(CONCURRENCY);
    },
    30_000,
  );

  // ─── Transfer numbers ──────────────────────────────────────────────────────

  it(
    `${CONCURRENCY} concurrent transfer-number requests produce ${CONCURRENCY} unique numbers`,
    async () => {
      const results = await Promise.all(
        Array.from({ length: CONCURRENCY }, () => transfersRepo.generateTransferNumber()),
      );

      const year = new Date().getFullYear();
      const pattern = new RegExp(`^TR-${year}-\\d{5}$`);
      for (const num of results) {
        expect(num).toMatch(pattern);
      }

      const unique = new Set(results);
      expect(unique.size).toBe(CONCURRENCY);
    },
    30_000,
  );

  // ─── Cross-type isolation ─────────────────────────────────────────────────
  // Purchase and transfer sequences are independent; their numbers must never
  // interfere with each other even when generated simultaneously.

  it('purchase and transfer sequences are independent (mixed concurrent generation)', async () => {
    const mixed = await Promise.all([
      ...Array.from({ length: 50 }, () => purchasesRepo.generatePurchaseNumber()),
      ...Array.from({ length: 50 }, () => transfersRepo.generateTransferNumber()),
    ]);

    const purchases = mixed.filter(n => n.startsWith('PO-'));
    const transfers = mixed.filter(n => n.startsWith('TR-'));

    expect(purchases.length).toBe(50);
    expect(transfers.length).toBe(50);

    // No duplicates within each type
    expect(new Set(purchases).size).toBe(50);
    expect(new Set(transfers).size).toBe(50);
  }, 30_000);
});
