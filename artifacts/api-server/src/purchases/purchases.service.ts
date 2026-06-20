import { Injectable } from '@nestjs/common';
import { PurchaseStatus } from '@prisma/client';
import { PurchasesRepository } from './purchases.repository';
import { LotsService } from '../lots/lots.service';
import { EventsService } from '../events/events.service';
import { PrismaService } from '../database/prisma.service';
import { LoggingService } from '../logging/logging.service';
import { CreatePurchaseDto } from './dto/create-purchase.dto';
import { ReceivePurchaseDto } from './dto/receive-purchase.dto';
import { QueryPurchaseDto } from './dto/query-purchase.dto';
import {
  NotFoundException,
  ConflictException,
  ValidationException,
} from '../common/exceptions/business.exception';

@Injectable()
export class PurchasesService {
  constructor(
    private readonly purchasesRepository: PurchasesRepository,
    private readonly lotsService: LotsService,
    private readonly eventsService: EventsService,
    private readonly prisma: PrismaService,
    private readonly logger: LoggingService,
  ) {}

  // ─── QUERIES ────────────────────────────────────────────────

  async findAll(query: QueryPurchaseDto) {
    return this.purchasesRepository.findAll(query);
  }

  async findById(id: string) {
    const purchase = await this.purchasesRepository.findById(id);
    if (!purchase) throw new NotFoundException('Purchase', id);
    return purchase;
  }

  // ─── CREATE ─────────────────────────────────────────────────

  /**
   * Creates a purchase order. This DOES NOT create inventory, lots, or movements.
   * A purchase is only an intention to buy. Inventory enters during receiving.
   */
  async create(dto: CreatePurchaseDto, userId?: string) {
    // Validate supplier exists and is active
    const supplier = await this.prisma.supplier.findUnique({ where: { id: dto.supplierId } });
    if (!supplier) throw new NotFoundException('Supplier', dto.supplierId);
    if (!supplier.isActive) {
      throw new ValidationException({ supplierId: 'Supplier is inactive and cannot accept new purchases' });
    }

    // Validate all variants exist
    await Promise.all(
      dto.items.map(async (item) => {
        const variant = await this.prisma.productVariant.findUnique({ where: { id: item.variantId } });
        if (!variant) throw new NotFoundException('ProductVariant', item.variantId);
      }),
    );

    if (!dto.items || dto.items.length === 0) {
      throw new ValidationException({ items: 'Purchase must have at least one item' });
    }

    const purchaseNumber = await this.purchasesRepository.generatePurchaseNumber();

    const purchase = await this.purchasesRepository.create({
      purchaseNumber,
      supplierId: dto.supplierId,
      purchaseDate: new Date(dto.purchaseDate),
      expectedDate: dto.expectedDate ? new Date(dto.expectedDate) : undefined,
      notes: dto.notes,
      createdBy: userId,
      items: dto.items,
    });

    await this.prisma.auditLog.create({
      data: {
        action: 'CREATE',
        resource: 'purchase',
        resourceId: purchase.id,
        newData: { purchaseNumber, supplierId: dto.supplierId, itemCount: dto.items.length },
        userId: userId ?? null,
      },
    });

    this.eventsService.publish(
      this.eventsService.createEvent('purchase.created', 'Purchase', purchase.id, {
        purchaseNumber: purchase.purchaseNumber,
        supplierId: purchase.supplierId,
        itemCount: purchase.items.length,
      }, { userId }),
    );

    this.logger.log(`Purchase created: ${purchaseNumber} — ${purchase.items.length} item(s)`, 'PurchasesService');
    return purchase;
  }

  // ─── APPROVE ─────────────────────────────────────────────────

  async approve(id: string, userId?: string) {
    const purchase = await this.purchasesRepository.findById(id);
    if (!purchase) throw new NotFoundException('Purchase', id);

    if (purchase.status !== PurchaseStatus.DRAFT) {
      throw new ValidationException({
        status: `Cannot approve purchase in '${purchase.status}' status. Only DRAFT purchases can be approved.`,
      });
    }

    const updated = await this.purchasesRepository.updateStatus(id, PurchaseStatus.APPROVED);

    await this.prisma.auditLog.create({
      data: {
        action: 'APPROVE',
        resource: 'purchase',
        resourceId: id,
        oldData: { status: purchase.status },
        newData: { status: PurchaseStatus.APPROVED },
        userId: userId ?? null,
      },
    });

    this.eventsService.publish(
      this.eventsService.createEvent('purchase.approved', 'Purchase', id, {
        purchaseNumber: purchase.purchaseNumber,
      }, { userId }),
    );

    this.logger.log(`Purchase approved: ${purchase.purchaseNumber}`, 'PurchasesService');
    return updated;
  }

  // ─── RECEIVE ─────────────────────────────────────────────────

  /**
   * Receive stock against a purchase item.
   * Supports partial receiving: receive 40, then 30, then 30 against an ordered qty of 100.
   * Delegates lot creation + inventory movement to LotsService (reuses existing FIFO/inventory infra).
   */
  async receive(purchaseId: string, dto: ReceivePurchaseDto, userId?: string) {
    const purchase = await this.purchasesRepository.findById(purchaseId);
    if (!purchase) throw new NotFoundException('Purchase', purchaseId);

    // Only APPROVED or PARTIALLY_RECEIVED purchases can be received
    if (
      purchase.status !== PurchaseStatus.APPROVED &&
      purchase.status !== PurchaseStatus.PARTIALLY_RECEIVED
    ) {
      throw new ValidationException({
        status: `Cannot receive stock for a purchase in '${purchase.status}' status. Must be APPROVED or PARTIALLY_RECEIVED.`,
      });
    }

    // Validate the purchase item belongs to this purchase
    const item = await this.purchasesRepository.findItemById(dto.purchaseItemId);
    if (!item) throw new NotFoundException('PurchaseItem', dto.purchaseItemId);
    if (item.purchaseId !== purchaseId) {
      throw new ValidationException({ purchaseItemId: 'Purchase item does not belong to this purchase' });
    }

    // Validate remaining quantity
    const remaining = item.orderedQuantity - item.receivedQuantity;
    if (dto.quantityReceived > remaining) {
      throw new ValidationException({
        quantityReceived: `Cannot receive ${dto.quantityReceived} units. Remaining to receive: ${remaining} (ordered: ${item.orderedQuantity}, already received: ${item.receivedQuantity})`,
      });
    }

    // Delegate to LotsService — this creates Lot + InventoryMovement(RECEIPT) + updates Inventory snapshot
    const lot = await this.lotsService.receive(
      {
        variantId: item.variantId,
        locationId: dto.locationId,
        lotCode: dto.lotCode,
        supplierReference: dto.supplierReference,
        receivedAt: dto.receivedDate,
        unitCost: Number(item.unitCost),
        quantity: dto.quantityReceived,
        notes: dto.notes,
      },
      userId,
    );

    // Update receivedQuantity on the item
    await this.purchasesRepository.incrementItemReceived(dto.purchaseItemId, dto.quantityReceived);

    // Recalculate purchase status
    const freshPurchase = await this.purchasesRepository.findById(purchaseId);
    const allReceived = freshPurchase!.items.every(
      (i) => i.receivedQuantity >= i.orderedQuantity,
    );
    const anyReceived = freshPurchase!.items.some((i) => i.receivedQuantity > 0);

    const newStatus = allReceived
      ? PurchaseStatus.RECEIVED
      : anyReceived
        ? PurchaseStatus.PARTIALLY_RECEIVED
        : PurchaseStatus.APPROVED;

    const updated = await this.purchasesRepository.updateStatus(purchaseId, newStatus);

    await this.prisma.auditLog.create({
      data: {
        action: 'RECEIVE',
        resource: 'purchase',
        resourceId: purchaseId,
        newData: {
          purchaseItemId: dto.purchaseItemId,
          quantityReceived: dto.quantityReceived,
          lotCode: lot.lotCode,
          lotId: lot.id,
          newStatus,
        },
        userId: userId ?? null,
      },
    });

    this.eventsService.publish(
      this.eventsService.createEvent('purchase.received', 'Purchase', purchaseId, {
        purchaseNumber: purchase.purchaseNumber,
        purchaseItemId: dto.purchaseItemId,
        quantityReceived: dto.quantityReceived,
        lotCode: lot.lotCode,
        newStatus,
      }, { userId }),
    );

    this.logger.log(
      `Purchase ${purchase.purchaseNumber}: received ${dto.quantityReceived} units → Lot ${lot.lotCode} — status: ${newStatus}`,
      'PurchasesService',
    );

    return { purchase: updated, lot };
  }

  // ─── CANCEL ──────────────────────────────────────────────────

  /**
   * Cancel a purchase. Only allowed for DRAFT or APPROVED status.
   * Cannot cancel once any inventory has been received.
   */
  async cancel(id: string, userId?: string) {
    const purchase = await this.purchasesRepository.findById(id);
    if (!purchase) throw new NotFoundException('Purchase', id);

    if (
      purchase.status !== PurchaseStatus.DRAFT &&
      purchase.status !== PurchaseStatus.APPROVED
    ) {
      throw new ValidationException({
        status: `Cannot cancel purchase in '${purchase.status}' status. Only DRAFT or APPROVED purchases can be cancelled.`,
      });
    }

    // Safety check: ensure no items have been received
    const anyReceived = purchase.items.some((i) => i.receivedQuantity > 0);
    if (anyReceived) {
      throw new ConflictException(
        `Cannot cancel purchase '${purchase.purchaseNumber}': some items have already been received. Create a return instead.`,
      );
    }

    const updated = await this.purchasesRepository.updateStatus(id, PurchaseStatus.CANCELLED);

    await this.prisma.auditLog.create({
      data: {
        action: 'CANCEL',
        resource: 'purchase',
        resourceId: id,
        oldData: { status: purchase.status },
        newData: { status: PurchaseStatus.CANCELLED },
        userId: userId ?? null,
      },
    });

    this.eventsService.publish(
      this.eventsService.createEvent('purchase.cancelled', 'Purchase', id, {
        purchaseNumber: purchase.purchaseNumber,
      }, { userId }),
    );

    this.logger.log(`Purchase cancelled: ${purchase.purchaseNumber}`, 'PurchasesService');
    return updated;
  }
}
