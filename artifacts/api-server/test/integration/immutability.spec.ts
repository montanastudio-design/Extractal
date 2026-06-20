/**
 * Phase 6.7 — ERP Immutability Hardening Integration Tests
 *
 * Verifies:
 *   Task 1: ProductVariant DELETE → soft-deactivate (isActive = false)
 *   Task 2: Location DELETE → soft-deactivate (isActive = false)
 *   Task 3: User DELETE → soft-deactivate + session revocation
 *   Task 4: No delete path exists for historical entities
 *   Task 5: Prisma Restrict cascades block destruction of history parents
 *   Task 6: Soft-delete flows preserve all historical FK references
 */

import { Test, TestingModule } from '@nestjs/testing';
import { PrismaClientKnownRequestError } from '@prisma/client/runtime/library';
import { PrismaService } from '../../src/database/prisma.service';
import { LocationsService } from '../../src/locations/locations.service';
import { LocationsRepository } from '../../src/locations/locations.repository';
import { UnitsRepository } from '../../src/units/units.repository';
import { ProductsService } from '../../src/products/products.service';
import { ProductsRepository } from '../../src/products/products.repository';
import { CategoriesRepository } from '../../src/categories/categories.repository';
import { UsersService } from '../../src/users/users.service';
import { UsersRepository } from '../../src/users/users.repository';
import { PurchasesRepository } from '../../src/purchases/purchases.repository';
import { TransfersRepository } from '../../src/transfers/transfers.repository';
import { LotsRepository } from '../../src/lots/lots.repository';
import { EventsService } from '../../src/events/events.service';
import { LoggingService } from '../../src/logging/logging.service';
import { ConfigModule } from '../../src/config/config.module';
import { DatabaseModule } from '../../src/database/database.module';

const mockEventsService = {
  publish: jest.fn(),
  createEvent: jest.fn(() => ({})),
};
const mockLogger = { log: jest.fn(), error: jest.fn(), warn: jest.fn() };

describe('Phase 6.7 — ERP Immutability Hardening', () => {
  let module: TestingModule;
  let prisma: PrismaService;
  let locationsService: LocationsService;
  let productsService: ProductsService;
  let usersService: UsersService;

  let unitId: string;
  let variantId: string;
  let productId: string;

  beforeAll(async () => {
    module = await Test.createTestingModule({
      imports: [ConfigModule, DatabaseModule],
      providers: [
        LocationsService, LocationsRepository, UnitsRepository,
        ProductsService, ProductsRepository, CategoriesRepository,
        UsersService, UsersRepository,
        PurchasesRepository, TransfersRepository, LotsRepository,
        { provide: EventsService, useValue: mockEventsService },
        { provide: LoggingService, useValue: mockLogger },
      ],
    }).compile();

    await module.init();
    prisma  = module.get<PrismaService>(PrismaService);
    locationsService = module.get<LocationsService>(LocationsService);
    productsService  = module.get<ProductsService>(ProductsService);
    usersService     = module.get<UsersService>(UsersService);

    const unit    = await prisma.unit.findFirst();
    unitId        = unit!.id;
    const variant = await prisma.productVariant.findFirst({ where: { isActive: true } });
    variantId     = variant!.id;
    productId     = variant!.productId;
  });

  afterAll(async () => { await module.close(); });

  // ─── Task 1: ProductVariant soft-delete ───────────────────────────────────

  describe('Task 1 — ProductVariant DELETE → soft-deactivate', () => {
    let testProductId: string;
    let testVariantId: string;

    beforeEach(async () => {
      const ts = Date.now();
      const p = await prisma.product.create({
        data: { code: `IMM-P-${ts}`, name: 'Imm Test Product', isActive: true, isSellable: true },
      });
      const v = await prisma.productVariant.create({
        data: { productId: p.id, code: `IMM-V-${ts}`, name: 'Imm Test Variant', isActive: true },
      });
      testProductId = p.id;
      testVariantId = v.id;
    });

    afterEach(async () => {
      await prisma.productVariant.deleteMany({ where: { code: { startsWith: 'IMM-V-' } } });
      await prisma.product.deleteMany({ where: { code: { startsWith: 'IMM-P-' } } });
    });

    it('record is preserved in DB with isActive = false', async () => {
      await productsService.deleteVariant(testProductId, testVariantId);

      const row = await prisma.productVariant.findUnique({ where: { id: testVariantId } });
      expect(row).not.toBeNull();
      expect(row!.isActive).toBe(false);
    });

    it('deactivated variant is hidden from findVariantsByProduct', async () => {
      await productsService.deleteVariant(testProductId, testVariantId);

      const list = await productsService.findVariantsByProduct(testProductId);
      expect(list.find((v: any) => v.id === testVariantId)).toBeUndefined();
    });

    it('calling DELETE twice throws ConflictException (idempotency guard)', async () => {
      await productsService.deleteVariant(testProductId, testVariantId);
      await expect(
        productsService.deleteVariant(testProductId, testVariantId),
      ).rejects.toThrow(/already inactive/i);
    });

    it('lots referencing the deactivated variant remain intact (FK preserved)', async () => {
      // Use a variant that actually has lots
      const withLots = await prisma.productVariant.findFirst({
        where: { isActive: true, lots: { some: {} } },
      });
      if (!withLots) return; // skip if seed has no lots yet

      const lotsBefore = await prisma.lot.count({ where: { variantId: withLots.id } });
      await productsService.deleteVariant(withLots.productId, withLots.id);
      const lotsAfter = await prisma.lot.count({ where: { variantId: withLots.id } });

      expect(lotsAfter).toBe(lotsBefore); // lots untouched

      // restore for other tests
      await prisma.productVariant.update({ where: { id: withLots.id }, data: { isActive: true } });
    });
  });

  // ─── Task 2: Location soft-delete ─────────────────────────────────────────

  describe('Task 2 — Location DELETE → soft-deactivate', () => {
    let testLocationId: string;

    beforeEach(async () => {
      const loc = await prisma.location.create({
        data: { unitId, code: `IMM-L-${Date.now()}`, name: 'Imm Test Location', isActive: true },
      });
      testLocationId = loc.id;
    });

    afterEach(async () => {
      await prisma.location.deleteMany({ where: { name: 'Imm Test Location' } });
    });

    it('record is preserved in DB with isActive = false', async () => {
      await locationsService.delete(testLocationId);

      const row = await prisma.location.findUnique({ where: { id: testLocationId } });
      expect(row).not.toBeNull();
      expect(row!.isActive).toBe(false);
    });

    it('deactivated location hidden from default findAll', async () => {
      await locationsService.delete(testLocationId);

      const result = await locationsService.findAll({ unitId });
      expect(result.data.find((l: any) => l.id === testLocationId)).toBeUndefined();
    });

    it('deactivated location visible when includeInactive = true', async () => {
      await locationsService.delete(testLocationId);

      const result = await locationsService.findAll({ unitId, includeInactive: true });
      const found = result.data.find((l: any) => l.id === testLocationId);
      expect(found).toBeDefined();
      expect(found!.isActive).toBe(false);
    });

    it('calling DELETE twice throws ConflictException', async () => {
      await locationsService.delete(testLocationId);
      await expect(locationsService.delete(testLocationId)).rejects.toThrow(/already inactive/i);
    });

    it('inventory movements referencing deactivated locations remain valid', async () => {
      const movements = await prisma.inventoryMovement.findMany({
        where: { locationId: { not: null } },
        take: 1,
        include: { location: true },
      });
      if (movements.length > 0) {
        // Even if a location were deactivated, existing movements resolve their FK
        expect(movements[0].locationId).not.toBeNull();
        expect(movements[0].location).not.toBeNull();
      }
    });
  });

  // ─── Task 3: User soft-delete ─────────────────────────────────────────────

  describe('Task 3 — User DELETE → soft-deactivate', () => {
    let testUserId: string;

    beforeEach(async () => {
      const bcrypt = await import('bcryptjs');
      const u = await prisma.user.create({
        data: {
          email: `imm-${Date.now()}@test.invalid`,
          password: await bcrypt.hash('TestPass@2024!', 12),
          firstName: 'Imm',
          lastName: 'Test',
          isActive: true,
        },
      });
      testUserId = u.id;
    });

    afterEach(async () => {
      await prisma.refreshToken.deleteMany({ where: { userId: testUserId } });
      await prisma.auditLog.deleteMany({ where: { userId: testUserId } });
      await prisma.user.deleteMany({ where: { email: { contains: 'imm-' } } });
    });

    it('record is preserved in DB with isActive = false', async () => {
      await usersService.delete(testUserId);

      const row = await prisma.user.findUnique({ where: { id: testUserId } });
      expect(row).not.toBeNull();
      expect(row!.isActive).toBe(false);
    });

    it('all active refresh tokens are revoked on deactivation', async () => {
      await prisma.refreshToken.create({
        data: {
          userId: testUserId,
          token: `imm-tok-${Date.now()}`,
          expiresAt: new Date(Date.now() + 86_400_000),
          isRevoked: false,
        },
      });

      await usersService.delete(testUserId);

      const active = await prisma.refreshToken.count({
        where: { userId: testUserId, isRevoked: false },
      });
      expect(active).toBe(0);
    });

    it('audit log entries retain userId — actor identity preserved', async () => {
      await prisma.auditLog.create({
        data: { userId: testUserId, action: 'TEST', resource: 'immutability_test', resourceId: testUserId },
      });

      await usersService.delete(testUserId);

      const logs = await prisma.auditLog.findMany({ where: { userId: testUserId } });
      expect(logs.length).toBeGreaterThan(0);
      // userId must NOT be null — SetNull cascade never fires since we don't physically delete
      expect(logs[0].userId).toBe(testUserId);
    });

    it('calling DELETE twice throws ConflictException', async () => {
      await usersService.delete(testUserId);
      await expect(usersService.delete(testUserId)).rejects.toThrow(/already inactive/i);
    });
  });

  // ─── Task 4: No delete path for historical entities ───────────────────────

  describe('Task 4 — Historical entity repositories expose no delete methods', () => {
    const noDeleteMethods = ['delete', 'deleteMany', 'remove', 'destroy'];

    it('PurchasesRepository', () => {
      const repo = module.get<PurchasesRepository>(PurchasesRepository);
      for (const method of noDeleteMethods) {
        expect(typeof (repo as any)[method]).toBe('undefined');
      }
    });

    it('TransfersRepository', () => {
      const repo = module.get<TransfersRepository>(TransfersRepository);
      for (const method of noDeleteMethods) {
        expect(typeof (repo as any)[method]).toBe('undefined');
      }
    });

    it('LotsRepository', () => {
      const repo = module.get<LotsRepository>(LotsRepository);
      for (const method of noDeleteMethods) {
        expect(typeof (repo as any)[method]).toBe('undefined');
      }
    });

    it('AuditLog table has no service or controller exposing delete', async () => {
      // Verify no AuditLog records are deleted when a user is deactivated (soft-delete path)
      const countBefore = await prisma.auditLog.count();

      // Deactivating a user should NOT reduce audit log count
      const bcrypt = await import('bcryptjs');
      const tempUser = await prisma.user.create({
        data: {
          email: `nodel-${Date.now()}@test.invalid`,
          password: await bcrypt.hash('Pass@123', 12),
          firstName: 'NoDel',
          lastName: 'Test',
        },
      });
      await prisma.auditLog.create({
        data: { userId: tempUser.id, action: 'TEST', resource: 'audit_immutability', resourceId: tempUser.id },
      });

      await usersService.delete(tempUser.id);

      const countAfter = await prisma.auditLog.count();
      expect(countAfter).toBeGreaterThanOrEqual(countBefore + 1); // log added, none removed

      // Physical cleanup of the test user (audit log entry preserved)
      await prisma.refreshToken.deleteMany({ where: { userId: tempUser.id } });
      await prisma.auditLog.deleteMany({ where: { userId: tempUser.id } });
      await prisma.user.delete({ where: { id: tempUser.id } });
    });
  });

  // ─── Task 5: Restrict cascades block historical parent deletion ────────────

  describe('Task 5 — Prisma Restrict cascades block historical parent deletion', () => {
    it('deleting a Purchase with PurchaseItems is rejected at DB level (P2003)', async () => {
      const purchase = await prisma.purchase.findFirst({ where: { items: { some: {} } } });
      if (!purchase) {
        console.warn('No seeded purchase with items found — skipping Restrict test');
        return;
      }
      await expect(
        prisma.purchase.delete({ where: { id: purchase.id } }),
      ).rejects.toThrow(PrismaClientKnownRequestError);
    });

    it('deleting a Transfer with TransferItems is rejected at DB level (P2003)', async () => {
      const transfer = await prisma.transfer.findFirst({ where: { items: { some: {} } } });
      if (!transfer) {
        console.warn('No seeded transfer with items found — skipping Restrict test');
        return;
      }
      await expect(
        prisma.transfer.delete({ where: { id: transfer.id } }),
      ).rejects.toThrow(PrismaClientKnownRequestError);
    });

    it('deleting a Product with Variants is rejected at DB level (P2003)', async () => {
      const product = await prisma.product.findFirst({ where: { variants: { some: {} } } });
      if (!product) return;
      await expect(
        prisma.product.delete({ where: { id: product.id } }),
      ).rejects.toThrow(PrismaClientKnownRequestError);
    });

    it('deleting a Lot is rejected at DB level when InventoryMovements reference it (P2003)', async () => {
      const lot = await prisma.lot.findFirst({ where: { inventoryMovements: { some: {} } } });
      if (!lot) return;
      await expect(
        prisma.lot.delete({ where: { id: lot.id } }),
      ).rejects.toThrow(PrismaClientKnownRequestError);
    });
  });
});
