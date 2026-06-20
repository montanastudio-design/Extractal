/**
 * Phase 6.8 — Final Hardening Integration Tests
 *
 * Verifies:
 *   Task 1: ProductsRepository has no deleteVariant() physical-delete method
 *   Task 2: Unit deletion blocked at DB level when Locations exist (Restrict)
 *   Task 3: Inventory FK restrictions (Restrict on variant + location)
 *   Task 4: Explicit count guards work correctly (no _count optionalchaining)
 *   Task 5: Product deletion guard blocks when variants exist
 *   Task 6: Unit deletion guard blocks when cash registers exist
 */

import { Test, TestingModule } from '@nestjs/testing';
import { PrismaClientKnownRequestError } from '@prisma/client/runtime/library';
import { PrismaService } from '../../src/database/prisma.service';
import { ProductsService } from '../../src/products/products.service';
import { ProductsRepository } from '../../src/products/products.repository';
import { CategoriesRepository } from '../../src/categories/categories.repository';
import { CategoriesService } from '../../src/categories/categories.service';
import { UnitsService } from '../../src/units/units.service';
import { UnitsRepository } from '../../src/units/units.repository';
import { LocationsService } from '../../src/locations/locations.service';
import { LocationsRepository } from '../../src/locations/locations.repository';
import { EventsService } from '../../src/events/events.service';
import { LoggingService } from '../../src/logging/logging.service';
import { ConfigModule } from '../../src/config/config.module';
import { DatabaseModule } from '../../src/database/database.module';

const mockEventsService = { publish: jest.fn(), createEvent: jest.fn(() => ({})) };
const mockLogger = { log: jest.fn(), error: jest.fn(), warn: jest.fn() };

describe('Phase 6.8 — Final Hardening', () => {
  let module: TestingModule;
  let prisma: PrismaService;
  let productsService: ProductsService;
  let productsRepository: ProductsRepository;
  let categoriesService: CategoriesService;
  let categoriesRepository: CategoriesRepository;
  let unitsService: UnitsService;
  let unitsRepository: UnitsRepository;
  let locationsService: LocationsService;

  beforeAll(async () => {
    module = await Test.createTestingModule({
      imports: [ConfigModule, DatabaseModule],
      providers: [
        ProductsService, ProductsRepository, CategoriesRepository,
        CategoriesService,
        UnitsService, UnitsRepository,
        LocationsService, LocationsRepository,
        { provide: EventsService, useValue: mockEventsService },
        { provide: LoggingService, useValue: mockLogger },
      ],
    }).compile();

    await module.init();
    prisma             = module.get<PrismaService>(PrismaService);
    productsService    = module.get<ProductsService>(ProductsService);
    productsRepository = module.get<ProductsRepository>(ProductsRepository);
    categoriesService  = module.get<CategoriesService>(CategoriesService);
    categoriesRepository = module.get<CategoriesRepository>(CategoriesRepository);
    unitsService       = module.get<UnitsService>(UnitsService);
    unitsRepository    = module.get<UnitsRepository>(UnitsRepository);
    locationsService   = module.get<LocationsService>(LocationsService);
  });

  afterAll(async () => { await module.close(); });

  // ─── Task 1: No physical deleteVariant in ProductsRepository ──────────────

  describe('Task 1 — ProductsRepository.deleteVariant() must not exist', () => {
    it('repository has no deleteVariant method', () => {
      expect(typeof (productsRepository as any).deleteVariant).toBe('undefined');
    });

    it('repository has no deleteVariant method — only ephemeral-data deletes remain', () => {
      const methods = Object.getOwnPropertyNames(
        Object.getPrototypeOf(productsRepository),
      ).filter((m) => m.toLowerCase().includes('delete'));

      // Must not contain the banned physical-delete path
      expect(methods).not.toContain('deleteVariant');

      // Expected delete methods: product (guarded by countVariants), price, image
      const allowed = new Set(['delete', 'deletePrice', 'deleteImage']);
      const unexpected = methods.filter((m) => !allowed.has(m));
      expect(unexpected).toHaveLength(0);
    });

    it('productsService.deleteVariant() routes to soft-deactivate (no physical delete)', async () => {
      const ts = Date.now();
      const p = await prisma.product.create({
        data: { code: `H8-P-${ts}`, name: 'H8 Test Product', isActive: true, isSellable: true },
      });
      const v = await prisma.productVariant.create({
        data: { productId: p.id, code: `H8-V-${ts}`, name: 'H8 Test Variant', isActive: true },
      });

      await productsService.deleteVariant(p.id, v.id);

      // Record must still exist
      const row = await prisma.productVariant.findUnique({ where: { id: v.id } });
      expect(row).not.toBeNull();
      expect(row!.isActive).toBe(false);

      // Cleanup
      await prisma.productVariant.delete({ where: { id: v.id } });
      await prisma.product.delete({ where: { id: p.id } });
    });
  });

  // ─── Task 2: Unit → Location Restrict at DB level ─────────────────────────

  describe('Task 2 — Unit deletion blocked at DB level when Locations exist', () => {
    let testUnitId: string;
    let testLocationId: string;

    beforeEach(async () => {
      const ts = Date.now();
      const unit = await prisma.unit.create({
        data: { code: `H8-U-${ts}`, name: 'H8 Test Unit', type: 'WAREHOUSE' },
      });
      testUnitId = unit.id;

      const loc = await prisma.location.create({
        data: { unitId: unit.id, code: `H8-L-${ts}`, name: 'H8 Test Location' },
      });
      testLocationId = loc.id;
    });

    afterEach(async () => {
      // Clean up location first, then unit (Restrict requires manual ordering)
      await prisma.location.deleteMany({ where: { id: testLocationId } }).catch(() => {});
      await prisma.unit.deleteMany({ where: { id: testUnitId } }).catch(() => {});
    });

    it('prisma.unit.delete() throws P2003 (Restrict) when unit has locations', async () => {
      await expect(
        prisma.unit.delete({ where: { id: testUnitId } }),
      ).rejects.toThrow(PrismaClientKnownRequestError);
    });

    it('unitsService.delete() throws ConflictException before hitting the DB', async () => {
      await expect(
        unitsService.delete(testUnitId),
      ).rejects.toThrow(/locations or cash registers/i);
    });

    it('unit can be deleted after its location is deactivated and removed', async () => {
      // Deactivate location (soft-delete)
      await locationsService.delete(testLocationId);

      // Deactivated location still exists in DB — must hard-delete for unit delete to succeed
      await prisma.location.delete({ where: { id: testLocationId } });

      // Now unit delete should succeed
      await expect(
        prisma.unit.delete({ where: { id: testUnitId } }),
      ).resolves.not.toThrow();

      testLocationId = ''; // already removed
      testUnitId = '';    // already removed
    });
  });

  // ─── Task 3: Inventory FK restrictions ────────────────────────────────────

  describe('Task 3 — Inventory FK Restrict (explicit onDelete: Restrict)', () => {
    it('deleting a ProductVariant with Inventory rows is rejected at DB level', async () => {
      const inventoryWithVariant = await prisma.inventory.findFirst({
        where: { variant: { isActive: true } },
        include: { variant: true },
      });
      if (!inventoryWithVariant) {
        console.warn('No seeded inventory found — skipping Inventory Restrict test');
        return;
      }
      await expect(
        prisma.productVariant.delete({ where: { id: inventoryWithVariant.variantId } }),
      ).rejects.toThrow(PrismaClientKnownRequestError);
    });

    it('deleting a Location with Inventory rows is rejected at DB level', async () => {
      const inventoryWithLocation = await prisma.inventory.findFirst({
        include: { location: true },
      });
      if (!inventoryWithLocation) return;

      await expect(
        prisma.location.delete({ where: { id: inventoryWithLocation.locationId } }),
      ).rejects.toThrow(PrismaClientKnownRequestError);
    });

    it('Inventory record itself can be removed (not a ledger row)', async () => {
      // Inventory is a snapshot aggregate, not historical. It can be removed
      // (though in practice it goes to 0, not deleted). Just verify no spurious Restrict.
      const ts = Date.now();
      const unit = await prisma.unit.create({
        data: { code: `H8-IU-${ts}`, name: 'H8 Inv Unit', type: 'WAREHOUSE' },
      });
      const loc = await prisma.location.create({
        data: { unitId: unit.id, code: `H8-IL-${ts}`, name: 'H8 Inv Loc' },
      });
      const p = await prisma.product.create({
        data: { code: `H8-IP-${ts}`, name: 'H8 Inv Product', isActive: true, isSellable: true },
      });
      const v = await prisma.productVariant.create({
        data: { productId: p.id, code: `H8-IV-${ts}`, name: 'H8 Inv Variant', isActive: true },
      });
      const inv = await prisma.inventory.create({
        data: { variantId: v.id, locationId: loc.id, quantity: 0 },
      });

      // Zero-quantity inventory record can be pruned
      await expect(
        prisma.inventory.delete({ where: { id: inv.id } }),
      ).resolves.not.toThrow();

      // Cleanup
      await prisma.productVariant.delete({ where: { id: v.id } });
      await prisma.product.delete({ where: { id: p.id } });
      await prisma.location.delete({ where: { id: loc.id } });
      await prisma.unit.delete({ where: { id: unit.id } });
    });
  });

  // ─── Task 4: Explicit count guards (no _count optional chaining) ──────────

  describe('Task 4 — Explicit count-based guards produce correct counts', () => {
    it('unitsRepository.countLocations() returns correct count', async () => {
      const unitWithLocs = await prisma.unit.findFirst({ where: { locations: { some: {} } } });
      if (!unitWithLocs) return;

      const count = await unitsRepository.countLocations(unitWithLocs.id);
      const actual = await prisma.location.count({ where: { unitId: unitWithLocs.id } });
      expect(count).toBe(actual);
      expect(count).toBeGreaterThan(0);
    });

    it('unitsRepository.countCashRegisters() returns correct count', async () => {
      const unitWithRegs = await prisma.unit.findFirst({ where: { cashRegisters: { some: {} } } });
      if (!unitWithRegs) return;

      const count = await unitsRepository.countCashRegisters(unitWithRegs.id);
      const actual = await prisma.cashRegister.count({ where: { unitId: unitWithRegs.id } });
      expect(count).toBe(actual);
      expect(count).toBeGreaterThan(0);
    });

    it('productsRepository.countVariants() returns correct count', async () => {
      const productWithVariants = await prisma.product.findFirst({
        where: { variants: { some: {} } },
      });
      if (!productWithVariants) return;

      const count = await productsRepository.countVariants(productWithVariants.id);
      const actual = await prisma.productVariant.count({ where: { productId: productWithVariants.id } });
      expect(count).toBe(actual);
      expect(count).toBeGreaterThan(0);
    });

    it('categoriesRepository.countProducts() returns correct count', async () => {
      const catWithProducts = await prisma.category.findFirst({
        where: { products: { some: {} } },
      });
      if (!catWithProducts) return;

      const count = await categoriesRepository.countProducts(catWithProducts.id);
      const actual = await prisma.product.count({ where: { categoryId: catWithProducts.id } });
      expect(count).toBe(actual);
      expect(count).toBeGreaterThan(0);
    });

    it('countLocations returns 0 for a brand-new unit (no false positives)', async () => {
      const ts = Date.now();
      const unit = await prisma.unit.create({
        data: { code: `H8-N-${ts}`, name: 'H8 Empty Unit', type: 'WAREHOUSE' },
      });
      const count = await unitsRepository.countLocations(unit.id);
      expect(count).toBe(0);
      await prisma.unit.delete({ where: { id: unit.id } });
    });
  });

  // ─── Task 5: Product deletion guard still works ────────────────────────────

  describe('Task 5 — Product deletion guard (explicit countVariants)', () => {
    it('deleting a product with variants throws ConflictException', async () => {
      const productWithVariants = await prisma.product.findFirst({
        where: { variants: { some: {} } },
      });
      if (!productWithVariants) return;

      await expect(
        productsService.delete(productWithVariants.id),
      ).rejects.toThrow(/has variants/i);
    });

    it('product with no variants can be deleted', async () => {
      const ts = Date.now();
      const p = await prisma.product.create({
        data: { code: `H8-DEL-${ts}`, name: 'H8 No-Variant Product', isActive: true, isSellable: true },
      });

      await expect(productsService.delete(p.id)).resolves.not.toThrow();

      const row = await prisma.product.findUnique({ where: { id: p.id } });
      expect(row).toBeNull(); // physically deleted (no variants to protect)
    });

    it('DB-level Restrict prevents product deletion when variants exist', async () => {
      const productWithVariants = await prisma.product.findFirst({
        where: { variants: { some: {} } },
      });
      if (!productWithVariants) return;

      await expect(
        prisma.product.delete({ where: { id: productWithVariants.id } }),
      ).rejects.toThrow(PrismaClientKnownRequestError);
    });
  });

  // ─── Task 6: Unit deletion guard (explicit countLocations + countRegisters) ─

  describe('Task 6 — Unit deletion guard (explicit count methods)', () => {
    it('deleting a unit with locations throws ConflictException from service', async () => {
      const unitWithLocs = await prisma.unit.findFirst({ where: { locations: { some: {} } } });
      if (!unitWithLocs) return;

      await expect(unitsService.delete(unitWithLocs.id)).rejects.toThrow(
        /locations or cash registers/i,
      );
    });

    it('deleting a unit with cash registers throws ConflictException from service', async () => {
      const unitWithRegs = await prisma.unit.findFirst({ where: { cashRegisters: { some: {} } } });
      if (!unitWithRegs) return;

      await expect(unitsService.delete(unitWithRegs.id)).rejects.toThrow(
        /locations or cash registers/i,
      );
    });

    it('empty unit can be physically deleted', async () => {
      const ts = Date.now();
      const unit = await prisma.unit.create({
        data: { code: `H8-EU-${ts}`, name: 'H8 Empty Unit Del', type: 'WAREHOUSE' },
      });

      await expect(unitsService.delete(unit.id)).resolves.not.toThrow();

      const row = await prisma.unit.findUnique({ where: { id: unit.id } });
      expect(row).toBeNull();
    });
  });
});
