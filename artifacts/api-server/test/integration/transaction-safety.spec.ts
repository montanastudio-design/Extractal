/**
 * Phase 6.5 — Transaction Safety Integration Tests
 *
 * These tests run against the real database (DATABASE_URL env var).
 * Each test cleans up its own data in afterEach.
 * Tests verify that partial failures leave no orphaned rows.
 */

import { Test, TestingModule } from '@nestjs/testing';
import { PrismaService } from '../../src/database/prisma.service';
import { LotsService } from '../../src/lots/lots.service';
import { InventoryService } from '../../src/inventory/inventory.service';
import { PurchasesService } from '../../src/purchases/purchases.service';
import { TransfersService } from '../../src/transfers/transfers.service';
import { LotsRepository } from '../../src/lots/lots.repository';
import { InventoryRepository } from '../../src/inventory/inventory.repository';
import { PurchasesRepository } from '../../src/purchases/purchases.repository';
import { TransfersRepository } from '../../src/transfers/transfers.repository';
import { EventsService } from '../../src/events/events.service';
import { LoggingService } from '../../src/logging/logging.service';
import { ConfigModule } from '../../src/config/config.module';
import { DatabaseModule } from '../../src/database/database.module';
import { InventoryMovementType, PurchaseStatus, TransferStatus } from '@prisma/client';

// ─── Stub helpers ────────────────────────────────────────────────────────────

const mockEventsService = {
  publish: jest.fn(),
  createEvent: jest.fn(() => ({})),
};

const mockLogger = {
  log: jest.fn(),
  error: jest.fn(),
  warn: jest.fn(),
};

// ─── Test setup ──────────────────────────────────────────────────────────────

describe('Phase 6.5 — Transaction Safety', () => {
  let module: TestingModule;
  let prisma: PrismaService;
  let lotsService: LotsService;
  let inventoryService: InventoryService;
  let purchasesService: PurchasesService;
  let transfersService: TransfersService;
  let lotsRepository: LotsRepository;
  let inventoryRepository: InventoryRepository;

  // Seed IDs resolved once before all tests
  let variantId: string;
  let locationAId: string;
  let locationBId: string;
  let supplierId: string;
  let unitId: string;

  beforeAll(async () => {
    module = await Test.createTestingModule({
      imports: [ConfigModule, DatabaseModule],
      providers: [
        LotsService,
        LotsRepository,
        InventoryService,
        InventoryRepository,
        PurchasesService,
        PurchasesRepository,
        TransfersService,
        TransfersRepository,
        { provide: EventsService, useValue: mockEventsService },
        { provide: LoggingService, useValue: mockLogger },
      ],
    }).compile();

    prisma = module.get(PrismaService);
    lotsService = module.get(LotsService);
    inventoryService = module.get(InventoryService);
    purchasesService = module.get(PurchasesService);
    transfersService = module.get(TransfersService);
    lotsRepository = module.get(LotsRepository);
    inventoryRepository = module.get(InventoryRepository);

    // ── Bootstrap minimal schema entities ────────────────────────
    // Find or create a unit (warehouse type)
    let unit = await prisma.unit.findFirst({ where: { type: 'WAREHOUSE' } });
    if (!unit) {
      unit = await prisma.unit.create({
        data: { code: 'TEST-UNIT', name: 'Test Unit', type: 'WAREHOUSE' },
      });
    }
    unitId = unit.id;

    // Find or create two locations
    let locA = await prisma.location.findFirst({ where: { code: 'TEST-LOC-A' } });
    if (!locA) {
      locA = await prisma.location.create({
        data: { code: 'TEST-LOC-A', name: 'Test Location A', unitId },
      });
    }
    locationAId = locA.id;

    let locB = await prisma.location.findFirst({ where: { code: 'TEST-LOC-B' } });
    if (!locB) {
      locB = await prisma.location.create({
        data: { code: 'TEST-LOC-B', name: 'Test Location B', unitId },
      });
    }
    locationBId = locB.id;

    // Find or create a supplier
    let sup = await prisma.supplier.findFirst({ where: { code: 'TEST-SUP' } });
    if (!sup) {
      sup = await prisma.supplier.create({
        data: {
          code: 'TEST-SUP', name: 'Test Supplier',
          isActive: true, email: 'test@sup.io', phone: '0000',
          address: 'Test',
        },
      });
    }
    supplierId = sup.id;

    // Find or create a product + variant
    let product = await prisma.product.findFirst({ where: { code: 'TEST-PROD' } });
    if (!product) {
      const category = await prisma.category.findFirst() ??
        await prisma.category.create({ data: { code: 'TEST-CAT', name: 'Test Category' } });

      product = await prisma.product.create({
        data: {
          code: 'TEST-PROD', name: 'Test Product', categoryId: category.id,
        },
      });
    }

    let variant = await prisma.productVariant.findFirst({ where: { code: 'TEST-VAR' } });
    if (!variant) {
      variant = await prisma.productVariant.create({
        data: { code: 'TEST-VAR', name: 'Test Variant', productId: product.id },
      });
    }
    variantId = variant.id;
  });

  afterAll(async () => {
    // Clean up all test data created across all tests
    await prisma.inventoryMovement.deleteMany({
      where: { OR: [{ locationId: locationAId }, { locationId: locationBId }] },
    });
    await prisma.inventory.deleteMany({
      where: { OR: [{ locationId: locationAId }, { locationId: locationBId }] },
    });
    await prisma.lot.deleteMany({ where: { lotCode: { startsWith: 'TEST-' } } });
    await prisma.purchaseItem.deleteMany({
      where: { purchase: { purchaseNumber: { startsWith: 'PO-TEST-' } } },
    });
    await prisma.purchase.deleteMany({ where: { purchaseNumber: { startsWith: 'PO-TEST-' } } });
    await prisma.transferItem.deleteMany({
      where: { transfer: { transferNumber: { startsWith: 'TR-TEST-' } } },
    });
    await prisma.transfer.deleteMany({ where: { transferNumber: { startsWith: 'TR-TEST-' } } });
    await module.close();
  });

  afterEach(async () => {
    // Per-test cleanup (movements, inventory, lots created by the test)
    await prisma.inventoryMovement.deleteMany({
      where: { OR: [{ locationId: locationAId }, { locationId: locationBId }] },
    });
    await prisma.inventory.deleteMany({
      where: { OR: [{ locationId: locationAId }, { locationId: locationBId }] },
    });
    await prisma.lot.deleteMany({ where: { lotCode: { startsWith: 'TEST-' } } });
  });

  // ────────────────────────────────────────────────────────────────────────────
  // TEST 1 — Lot receive: successful path commits everything atomically
  // ────────────────────────────────────────────────────────────────────────────
  it('1 — lot receive commits Lot + Movement + Inventory snapshot atomically', async () => {
    const lot = await lotsService.receive({
      variantId,
      locationId: locationAId,
      lotCode: 'TEST-LOT-01',
      receivedAt: new Date().toISOString(),
      unitCost: 5.00,
      quantity: 100,
    });

    expect(lot.lotCode).toBe('TEST-LOT-01');
    expect(lot.remainingQuantity).toBe(100);

    const movement = await prisma.inventoryMovement.findFirst({
      where: { lotId: lot.id, type: InventoryMovementType.RECEIPT },
    });
    expect(movement).not.toBeNull();
    expect(movement!.quantity).toBe(100);

    const qty = await inventoryRepository.getQuantity(variantId, locationAId);
    expect(qty).toBe(100);

    const auditEntry = await prisma.auditLog.findFirst({
      where: { resource: 'lot', resourceId: lot.id, action: 'RECEIVE' },
    });
    expect(auditEntry).not.toBeNull();
  });

  // ────────────────────────────────────────────────────────────────────────────
  // TEST 2 — Failed lot receive: nothing committed if write step throws
  // ────────────────────────────────────────────────────────────────────────────
  it('2 — failed lot receive rolls back Lot + Movement + Inventory snapshot', async () => {
    // Corrupt the inventoryRepository.createMovement inside the tx to force a mid-tx failure
    const originalCreate = inventoryRepository.createMovement.bind(inventoryRepository);
    let callCount = 0;
    jest.spyOn(inventoryRepository, 'createMovement').mockImplementation(async (data, tx) => {
      if (++callCount === 1) throw new Error('Injected failure: simulated DB write error');
      return originalCreate(data, tx);
    });

    await expect(
      lotsService.receive({
        variantId,
        locationId: locationAId,
        lotCode: 'TEST-LOT-FAIL',
        receivedAt: new Date().toISOString(),
        unitCost: 5.00,
        quantity: 50,
      }),
    ).rejects.toThrow('Injected failure');

    // Verify nothing was committed
    const lot = await prisma.lot.findFirst({ where: { lotCode: 'TEST-LOT-FAIL' } });
    expect(lot).toBeNull();

    const movements = await prisma.inventoryMovement.findMany({
      where: { locationId: locationAId },
    });
    expect(movements).toHaveLength(0);

    const qty = await inventoryRepository.getQuantity(variantId, locationAId);
    expect(qty).toBe(0);

    jest.spyOn(inventoryRepository, 'createMovement').mockRestore();
  });

  // ────────────────────────────────────────────────────────────────────────────
  // TEST 3 — Failed purchase receive: lot + inventory roll back on item update failure
  // ────────────────────────────────────────────────────────────────────────────
  it('3 — failed purchase receive rolls back lot + inventory + item increment', async () => {
    // Create and approve a purchase
    const purchaseNumber = `PO-TEST-${Date.now()}`;
    const purchase = await prisma.purchase.create({
      data: {
        purchaseNumber,
        supplierId,
        purchaseDate: new Date(),
        status: PurchaseStatus.APPROVED,
        items: {
          create: [{ variantId, orderedQuantity: 100, unitCost: 5.00 }],
        },
      },
      include: { items: true },
    });
    const itemId = purchase.items[0].id;

    // Inject failure at incrementItemReceived step (after lot is created in tx)
    const originalIncrement = purchasesService['purchasesRepository'].incrementItemReceived.bind(
      purchasesService['purchasesRepository'],
    );
    jest.spyOn(purchasesService['purchasesRepository'], 'incrementItemReceived').mockImplementation(
      async (id, qty, tx) => {
        throw new Error('Injected failure: simulated increment error');
      },
    );

    await expect(
      purchasesService.receive(purchase.id, {
        purchaseItemId: itemId,
        quantityReceived: 50,
        locationId: locationAId,
        lotCode: 'TEST-LOT-PO-FAIL',
        receivedDate: new Date().toISOString(),
      }),
    ).rejects.toThrow('Injected failure');

    // No lot committed
    const lot = await prisma.lot.findFirst({ where: { lotCode: 'TEST-LOT-PO-FAIL' } });
    expect(lot).toBeNull();

    // No movements committed
    const movements = await prisma.inventoryMovement.findMany({
      where: { locationId: locationAId },
    });
    expect(movements).toHaveLength(0);

    // Purchase item still shows 0 received
    const item = await prisma.purchaseItem.findUnique({ where: { id: itemId } });
    expect(item!.receivedQuantity).toBe(0);

    // Cleanup
    jest.spyOn(purchasesService['purchasesRepository'], 'incrementItemReceived').mockRestore();
    await prisma.purchaseItem.deleteMany({ where: { purchaseId: purchase.id } });
    await prisma.purchase.delete({ where: { id: purchase.id } });
  });

  // ────────────────────────────────────────────────────────────────────────────
  // TEST 4 — Failed transfer ship: lots + movements roll back on status update failure
  // ────────────────────────────────────────────────────────────────────────────
  it('4 — failed transfer ship rolls back lot consumption + TRANSFER_OUT movements', async () => {
    // Seed inventory
    await lotsService.receive({
      variantId,
      locationId: locationAId,
      lotCode: 'TEST-LOT-SHIP-SEED',
      receivedAt: new Date().toISOString(),
      unitCost: 5,
      quantity: 80,
    });

    const qtyBefore = await inventoryRepository.getQuantity(variantId, locationAId);
    expect(qtyBefore).toBe(80);

    // Create and approve a transfer
    const transfer = await prisma.transfer.create({
      data: {
        transferNumber: `TR-TEST-${Date.now()}`,
        sourceLocationId: locationAId,
        destinationLocationId: locationBId,
        transferDate: new Date(),
        status: TransferStatus.APPROVED,
        items: { create: [{ variantId, quantity: 30 }] },
      },
      include: { items: { include: { variant: true } } },
    });

    // Inject failure at updateStatus (after all lot/movement writes inside tx)
    const originalUpdateStatus = transfersService['transfersRepository'].updateStatus.bind(
      transfersService['transfersRepository'],
    );
    jest.spyOn(transfersService['transfersRepository'], 'updateStatus').mockImplementation(
      async (id, status, tx) => {
        if (status === TransferStatus.IN_TRANSIT) {
          throw new Error('Injected failure: simulated status update error');
        }
        return originalUpdateStatus(id, status, tx);
      },
    );

    await expect(transfersService.ship(transfer.id)).rejects.toThrow('Injected failure');

    // Inventory at source must be unchanged (rollback worked)
    const qtyAfter = await inventoryRepository.getQuantity(variantId, locationAId);
    expect(qtyAfter).toBe(80);

    // No TRANSFER_OUT movements committed
    const movements = await prisma.inventoryMovement.findMany({
      where: { locationId: locationAId, type: InventoryMovementType.TRANSFER_OUT },
    });
    expect(movements).toHaveLength(0);

    // Lot remaining quantity unchanged
    const lot = await prisma.lot.findFirst({ where: { lotCode: 'TEST-LOT-SHIP-SEED' } });
    expect(lot!.remainingQuantity).toBe(80);

    // Transfer still APPROVED (not IN_TRANSIT)
    const t = await prisma.transfer.findUnique({ where: { id: transfer.id } });
    expect(t!.status).toBe(TransferStatus.APPROVED);

    jest.spyOn(transfersService['transfersRepository'], 'updateStatus').mockRestore();

    // Transfer cleanup
    await prisma.transferItem.deleteMany({ where: { transferId: transfer.id } });
    await prisma.transfer.delete({ where: { id: transfer.id } });
  });

  // ────────────────────────────────────────────────────────────────────────────
  // TEST 5 — Failed transfer receive: destination inventory rolls back
  // ────────────────────────────────────────────────────────────────────────────
  it('5 — failed transfer receive rolls back TRANSFER_IN movements + destination inventory', async () => {
    // Seed source and create an IN_TRANSIT transfer
    await lotsService.receive({
      variantId,
      locationId: locationAId,
      lotCode: 'TEST-LOT-RCV-SEED',
      receivedAt: new Date().toISOString(),
      unitCost: 5,
      quantity: 100,
    });

    // Manually set the transfer to IN_TRANSIT state
    const transfer = await prisma.transfer.create({
      data: {
        transferNumber: `TR-TEST-RCV-${Date.now()}`,
        sourceLocationId: locationAId,
        destinationLocationId: locationBId,
        transferDate: new Date(),
        status: TransferStatus.IN_TRANSIT,
        items: { create: [{ variantId, quantity: 40 }] },
      },
    });

    // Inject failure at markAllItemsReceived (after movements + snapshot writes)
    jest.spyOn(transfersService['transfersRepository'], 'markAllItemsReceived').mockImplementation(
      async () => {
        throw new Error('Injected failure: simulated mark received error');
      },
    );

    await expect(transfersService.receive(transfer.id)).rejects.toThrow('Injected failure');

    // Destination inventory must be 0 (rollback)
    const destQty = await inventoryRepository.getQuantity(variantId, locationBId);
    expect(destQty).toBe(0);

    // No TRANSFER_IN movements at destination
    const movements = await prisma.inventoryMovement.findMany({
      where: { locationId: locationBId, type: InventoryMovementType.TRANSFER_IN },
    });
    expect(movements).toHaveLength(0);

    // Transfer still IN_TRANSIT
    const t = await prisma.transfer.findUnique({ where: { id: transfer.id } });
    expect(t!.status).toBe(TransferStatus.IN_TRANSIT);

    jest.spyOn(transfersService['transfersRepository'], 'markAllItemsReceived').mockRestore();
    await prisma.transferItem.deleteMany({ where: { transferId: transfer.id } });
    await prisma.transfer.delete({ where: { id: transfer.id } });
  });

  // ────────────────────────────────────────────────────────────────────────────
  // TEST 6 — Concurrent ship requests cannot double-consume inventory (FOR UPDATE)
  // ────────────────────────────────────────────────────────────────────────────
  it('6 — concurrent ship calls on the same transfer: only one succeeds', async () => {
    await lotsService.receive({
      variantId,
      locationId: locationAId,
      lotCode: 'TEST-LOT-CONCURRENT-SHIP',
      receivedAt: new Date().toISOString(),
      unitCost: 5,
      quantity: 60,
    });

    const transfer = await prisma.transfer.create({
      data: {
        transferNumber: `TR-TEST-CONC-${Date.now()}`,
        sourceLocationId: locationAId,
        destinationLocationId: locationBId,
        transferDate: new Date(),
        status: TransferStatus.APPROVED,
        items: { create: [{ variantId, quantity: 30 }] },
      },
    });

    // Fire two concurrent ship() calls on the same transfer
    const results = await Promise.allSettled([
      transfersService.ship(transfer.id),
      transfersService.ship(transfer.id),
    ]);

    const succeeded = results.filter((r) => r.status === 'fulfilled');
    const failed = results.filter((r) => r.status === 'rejected');

    // Exactly one must succeed, one must fail (status lock rejects the second)
    expect(succeeded).toHaveLength(1);
    expect(failed).toHaveLength(1);

    // Inventory must only be decremented once
    const lotAfter = await prisma.lot.findFirst({ where: { lotCode: 'TEST-LOT-CONCURRENT-SHIP' } });
    expect(lotAfter!.remainingQuantity).toBe(30); // started 60, consumed 30 once

    const srcQty = await inventoryRepository.getQuantity(variantId, locationAId);
    expect(srcQty).toBe(30); // 60 - 30 = 30

    await prisma.transferItem.deleteMany({ where: { transferId: transfer.id } });
    await prisma.transfer.delete({ where: { id: transfer.id } });
  });

  // ────────────────────────────────────────────────────────────────────────────
  // TEST 7 — Concurrent purchase receives cannot double-receive (FOR UPDATE)
  // ────────────────────────────────────────────────────────────────────────────
  it('7 — concurrent receive calls on the same purchase item: only one succeeds', async () => {
    const purchaseNumber = `PO-TEST-CONC-${Date.now()}`;
    const purchase = await prisma.purchase.create({
      data: {
        purchaseNumber,
        supplierId,
        purchaseDate: new Date(),
        status: PurchaseStatus.APPROVED,
        items: {
          create: [{ variantId, orderedQuantity: 100, unitCost: 5.00 }],
        },
      },
      include: { items: true },
    });
    const itemId = purchase.items[0].id;

    const receiveDto = {
      purchaseItemId: itemId,
      quantityReceived: 100,
      locationId: locationAId,
      lotCode: `TEST-LOT-CONC-RCV`,
      receivedDate: new Date().toISOString(),
    };

    const results = await Promise.allSettled([
      purchasesService.receive(purchase.id, receiveDto),
      purchasesService.receive(purchase.id, { ...receiveDto, lotCode: 'TEST-LOT-CONC-RCV-2' }),
    ]);

    const succeeded = results.filter((r) => r.status === 'fulfilled');
    expect(succeeded).toHaveLength(1);

    // Only one lot should exist (the second receive must fail — either by status lock
    // or by the remaining-quantity validation post-lock)
    const lots = await prisma.lot.findMany({
      where: { lotCode: { in: ['TEST-LOT-CONC-RCV', 'TEST-LOT-CONC-RCV-2'] } },
    });
    expect(lots).toHaveLength(1);

    // receivedQuantity on item must be exactly 100 (not 200)
    const item = await prisma.purchaseItem.findUnique({ where: { id: itemId } });
    expect(item!.receivedQuantity).toBe(100);

    await prisma.purchaseItem.deleteMany({ where: { purchaseId: purchase.id } });
    await prisma.purchase.delete({ where: { id: purchase.id } });
  });

  // ────────────────────────────────────────────────────────────────────────────
  // TEST 8 — Lot remaining quantity never goes negative (DB constraint + tx)
  // ────────────────────────────────────────────────────────────────────────────
  it('8 — lot remaining_quantity never becomes negative under concurrent FIFO consumption', async () => {
    // Seed exactly 20 units across 1 lot
    const lot = await lotsService.receive({
      variantId,
      locationId: locationAId,
      lotCode: 'TEST-LOT-NEG-GUARD',
      receivedAt: new Date().toISOString(),
      unitCost: 5,
      quantity: 20,
    });

    // Attempt two concurrent negative adjustments that together exceed the lot qty
    const [r1, r2] = await Promise.allSettled([
      inventoryService.adjust(
        { variantId, locationId: locationAId, quantity: 15, direction: 'NEGATIVE' as any },
      ),
      inventoryService.adjust(
        { variantId, locationId: locationAId, quantity: 15, direction: 'NEGATIVE' as any },
      ),
    ]);

    // At most one can succeed (together they require 30, only 20 available)
    const successes = [r1, r2].filter((r) => r.status === 'fulfilled').length;
    expect(successes).toBeLessThanOrEqual(1);

    // The lot must never have gone negative
    const lotAfter = await prisma.lot.findUnique({ where: { id: lot.id } });
    expect(lotAfter!.remainingQuantity).toBeGreaterThanOrEqual(0);

    // Inventory snapshot must also be non-negative
    const qty = await inventoryRepository.getQuantity(variantId, locationAId);
    expect(qty).toBeGreaterThanOrEqual(0);
  });
});
