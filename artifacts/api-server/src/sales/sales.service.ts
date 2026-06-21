import { Injectable } from '@nestjs/common';
import { InventoryMovementType, PaymentStatus, PosSessionStatus, Prisma, SaleStatus } from '@prisma/client';
import { SalesRepository, QuerySaleParams } from './sales.repository';
import { CustomersRepository } from '../customers/customers.repository';
import { PaymentsRepository } from '../payments/payments.repository';
import { PosSessionsRepository } from '../pos-sessions/pos-sessions.repository';
import { InventoryRepository } from '../inventory/inventory.repository';
import { LotsRepository } from '../lots/lots.repository';
import { EventsService } from '../events/events.service';
import { PrismaService } from '../database/prisma.service';
import { LoggingService } from '../logging/logging.service';
import {
  NotFoundException,
  ValidationException,
} from '../common/exceptions/business.exception';

type Tx = Prisma.TransactionClient;

@Injectable()
export class SalesService {
  constructor(
    private readonly salesRepository: SalesRepository,
    private readonly customersRepository: CustomersRepository,
    private readonly paymentsRepository: PaymentsRepository,
    private readonly posSessionsRepository: PosSessionsRepository,
    private readonly inventoryRepository: InventoryRepository,
    private readonly lotsRepository: LotsRepository,
    private readonly eventsService: EventsService,
    private readonly prisma: PrismaService,
    private readonly logger: LoggingService,
  ) {}

  // ─── QUERIES ────────────────────────────────────────────────

  async findAll(params: QuerySaleParams) {
    return this.salesRepository.findAll(params);
  }

  async findById(id: string) {
    const sale = await this.salesRepository.findById(id);
    if (!sale) throw new NotFoundException('Sale', id);
    return sale;
  }

  // ─── CREATE DRAFT ────────────────────────────────────────────

  /**
   * Create a Sale in DRAFT status with zero totals.
   * Items are added separately via addItemToDraft().
   */
  async createDraftSale(
    data: {
      unitId: string;
      cashRegisterId?: string;
      posSessionId?: string;
      userId: string;
      customerId?: string;
      sourceLocationId: string;
      saleDate?: Date;
      notes?: string;
    },
    userId?: string,
  ) {
    // Validate unit
    const unit = await this.prisma.unit.findUnique({ where: { id: data.unitId } });
    if (!unit) throw new NotFoundException('Unit', data.unitId);

    // Validate source location
    const location = await this.prisma.location.findUnique({
      where: { id: data.sourceLocationId },
    });
    if (!location) throw new NotFoundException('Location', data.sourceLocationId);

    // Validate customer (optional)
    if (data.customerId) {
      const customer = await this.customersRepository.findById(data.customerId);
      if (!customer) throw new NotFoundException('Customer', data.customerId);
      if (!customer.isActive) {
        throw new ValidationException({ customerId: 'Customer is inactive' });
      }
    }

    // Validate cash register (optional)
    if (data.cashRegisterId) {
      const register = await this.prisma.cashRegister.findUnique({
        where: { id: data.cashRegisterId },
      });
      if (!register) throw new NotFoundException('CashRegister', data.cashRegisterId);
    }

    // Validate POS session (optional — must be OPEN)
    if (data.posSessionId) {
      const session = await this.posSessionsRepository.findById(data.posSessionId);
      if (!session) throw new NotFoundException('PosSession', data.posSessionId);
      if (session.status !== PosSessionStatus.OPEN) {
        throw new ValidationException({
          posSessionId:
            `POS session '${session.sessionNumber}' is not OPEN (status: ${session.status})`,
        });
      }
    }

    const saleNumber = await this.salesRepository.generateSaleNumber();

    const sale = await this.salesRepository.createDraft({
      saleNumber,
      unitId: data.unitId,
      cashRegisterId: data.cashRegisterId,
      posSessionId: data.posSessionId,
      userId: data.userId,
      customerId: data.customerId,
      sourceLocationId: data.sourceLocationId,
      saleDate: data.saleDate ?? new Date(),
      subtotal: 0,
      taxAmount: 0,
      discountAmount: 0,
      totalAmount: 0,
      notes: data.notes,
    });

    await this.prisma.auditLog.create({
      data: {
        action: 'CREATE',
        resource: 'sale',
        resourceId: sale.id,
        newData: {
          saleNumber,
          unitId: data.unitId,
          sourceLocationId: data.sourceLocationId,
        },
        userId: userId ?? null,
      },
    });

    this.eventsService.publish(
      this.eventsService.createEvent(
        'sale.created',
        'Sale',
        sale.id,
        { saleNumber: sale.saleNumber, unitId: sale.unitId, status: sale.status },
        { userId },
      ),
    );

    this.logger.log(`Sale created (DRAFT): ${saleNumber}`, 'SalesService');
    return sale;
  }

  // ─── ADD ITEM TO DRAFT ───────────────────────────────────────

  /**
   * Add a product variant line to a DRAFT sale.
   * Caller supplies unitPrice — price lookup is a Phase 7.4 concern.
   * Totals are recalculated atomically after the insert.
   */
  async addItemToDraft(
    saleId: string,
    item: {
      variantId: string;
      quantity: number;
      unitPrice: number;
      discountAmount?: number;
      taxRate?: number;
      notes?: string;
    },
    userId?: string,
  ) {
    const sale = await this.salesRepository.findById(saleId);
    if (!sale) throw new NotFoundException('Sale', saleId);

    if (sale.status !== SaleStatus.DRAFT) {
      throw new ValidationException({
        status:
          `Cannot modify sale '${sale.saleNumber}' — only DRAFT sales accept new items ` +
          `(current: ${sale.status})`,
      });
    }

    const variant = await this.prisma.productVariant.findUnique({
      where: { id: item.variantId },
    });
    if (!variant) throw new NotFoundException('ProductVariant', item.variantId);
    if (!variant.isActive) {
      throw new ValidationException({
        variantId: `Product variant '${variant.code}' is inactive`,
      });
    }

    if (item.quantity <= 0) {
      throw new ValidationException({ quantity: 'Quantity must be greater than zero' });
    }
    if (item.unitPrice < 0) {
      throw new ValidationException({ unitPrice: 'Unit price cannot be negative' });
    }

    const discount = item.discountAmount ?? 0;
    const taxRate  = item.taxRate ?? 0;
    const gross    = item.quantity * item.unitPrice;
    const taxAmt   = parseFloat((gross * taxRate).toFixed(4));
    const lineTotal = parseFloat((gross - discount + taxAmt).toFixed(4));

    await this.prisma.saleItem.create({
      data: {
        saleId,
        variantId: item.variantId,
        quantity:       item.quantity,
        unitPrice:      item.unitPrice,
        discountAmount: discount,
        taxRate,
        taxAmount:  taxAmt,
        lineTotal,
        notes: item.notes ?? null,
      },
    });

    const updated = await this.recalculateTotals(saleId);

    this.logger.log(
      `Item added to sale ${sale.saleNumber}: variant ${variant.code} × ${item.quantity} @ ${item.unitPrice}`,
      'SalesService',
    );

    return updated;
  }

  // ─── REMOVE ITEM FROM DRAFT ──────────────────────────────────

  /**
   * Remove a SaleItem from a DRAFT sale.
   * Safe to delete because FIFO lot allocation only runs at confirmSale,
   * so no SaleItemLot rows exist yet (FK Restrict would block deletion otherwise).
   */
  async removeItemFromDraft(saleId: string, itemId: string, userId?: string) {
    const sale = await this.salesRepository.findById(saleId);
    if (!sale) throw new NotFoundException('Sale', saleId);

    if (sale.status !== SaleStatus.DRAFT) {
      throw new ValidationException({
        status:
          `Cannot modify sale '${sale.saleNumber}' — only DRAFT sales allow item removal ` +
          `(current: ${sale.status})`,
      });
    }

    const item = await this.prisma.saleItem.findUnique({ where: { id: itemId } });
    if (!item) throw new NotFoundException('SaleItem', itemId);
    if (item.saleId !== saleId) {
      throw new ValidationException({ itemId: 'Item does not belong to this sale' });
    }

    await this.prisma.saleItem.delete({ where: { id: itemId } });

    const updated = await this.recalculateTotals(saleId);

    this.logger.log(
      `Item ${itemId} removed from sale ${sale.saleNumber}`,
      'SalesService',
    );

    return updated;
  }

  // ─── RECALCULATE TOTALS ──────────────────────────────────────

  /**
   * Recompute Sale header totals from current SaleItem rows.
   *
   *   subtotal       = SUM(unitPrice × quantity)   per item
   *   discountAmount = SUM(item.discountAmount)
   *   taxAmount      = SUM(item.taxAmount)
   *   totalAmount    = subtotal − discountAmount + taxAmount
   *
   * Accepts an optional tx so it can be composed inside larger transactions.
   */
  async recalculateTotals(saleId: string, tx?: Tx) {
    const items = await this.salesRepository.findItems(saleId);

    const subtotal = parseFloat(
      items.reduce((s, i) => s + Number(i.unitPrice) * i.quantity, 0).toFixed(4),
    );
    const discountAmount = parseFloat(
      items.reduce((s, i) => s + Number(i.discountAmount), 0).toFixed(4),
    );
    const taxAmount = parseFloat(
      items.reduce((s, i) => s + Number(i.taxAmount), 0).toFixed(4),
    );
    const totalAmount = parseFloat((subtotal - discountAmount + taxAmount).toFixed(4));

    return this.salesRepository.update(
      saleId,
      { subtotal, taxAmount, discountAmount, totalAmount },
      tx,
    );
  }

  // ─── CONFIRM SALE ────────────────────────────────────────────

  /**
   * Confirm a DRAFT sale — fully atomic.
   *
   * Transaction scope:
   *   SELECT FOR UPDATE on sale row     ← serialises concurrent confirms
   *   Re-validate DRAFT status          ← post-lock consistency
   *   Per item:
   *     getQuantity (post-lock)         ← re-check stock inside tx
   *     consumeItemFIFO()               ← FOR UPDATE on lots, decrement remainingQuantity
   *     saleItemLot.create × N          ← write-once lot audit rows
   *     createMovement SALE × N         ← one movement per lot consumed
   *     upsertQuantity (−item.qty)      ← decrement location snapshot
   *   sale.update → CONFIRMED
   *   auditLog.create
   *
   * Events published after the transaction commits.
   */
  async confirmSale(id: string, userId?: string) {
    // ── Pre-flight (outside tx — fast fail, no lock held) ──────
    const salePrecheck = await this.salesRepository.findById(id);
    if (!salePrecheck) throw new NotFoundException('Sale', id);

    if (salePrecheck.status !== SaleStatus.DRAFT) {
      throw new ValidationException({
        status:
          `Cannot confirm sale '${salePrecheck.saleNumber}' — must be DRAFT ` +
          `(current: ${salePrecheck.status})`,
      });
    }

    if (!salePrecheck.items || salePrecheck.items.length === 0) {
      throw new ValidationException({
        items: 'Sale must have at least one item before it can be confirmed',
      });
    }

    // Per-item stock pre-flight (outside tx — fast fail)
    for (const item of salePrecheck.items) {
      const available = await this.inventoryRepository.getQuantity(
        item.variantId,
        salePrecheck.sourceLocationId,
      );
      if (available < item.quantity) {
        throw new ValidationException({
          [`item.${item.variantId}`]:
            `Insufficient stock for variant '${item.variant.code}'. ` +
            `Available: ${available}, required: ${item.quantity}`,
        });
      }
    }

    // ── Atomic transaction ─────────────────────────────────────
    const result = await this.prisma.$transaction(async (tx) => {
      // Exclusive row lock — serialises concurrent confirmSale calls for this sale
      await tx.$executeRaw`SELECT id FROM sales WHERE id::text = ${id} FOR UPDATE`;

      const sale = await this.salesRepository.findById(id, tx);
      if (!sale) throw new NotFoundException('Sale', id);

      if (sale.status !== SaleStatus.DRAFT) {
        throw new ValidationException({
          status:
            `Sale '${sale.saleNumber}' is no longer DRAFT (concurrent update detected): ${sale.status}`,
        });
      }

      let lotRowCount = 0;

      for (const item of sale.items) {
        // Re-check stock inside tx (post-lock, consistent view)
        const lockedQty = await this.inventoryRepository.getQuantity(
          item.variantId,
          sale.sourceLocationId,
          tx,
        );
        if (lockedQty < item.quantity) {
          throw new ValidationException({
            [`item.${item.variantId}`]:
              `Insufficient stock (concurrent update detected) for variant '${item.variant.code}'. ` +
              `Available: ${lockedQty}, required: ${item.quantity}`,
          });
        }

        // FIFO lot consumption (FOR UPDATE locks lots rows inside consumeItemFIFO)
        const consumed = await this.consumeItemFIFO(item.variantId, item.quantity, tx);

        for (const c of consumed) {
          // Write-once SaleItemLot row — FIFO audit junction
          await tx.saleItemLot.create({
            data: {
              saleItemId: item.id,
              lotId:      c.lotId,
              quantity:   c.consumed,
              unitCost:   parseFloat(c.unitCost),
              isReversal: false,
            },
          });

          // InventoryMovement — one SALE record per lot consumed
          await this.inventoryRepository.createMovement(
            {
              variantId:     item.variantId,
              locationId:    sale.sourceLocationId,
              lotId:         c.lotId,
              type:          InventoryMovementType.SALE,
              quantity:      c.consumed,
              referenceType: 'sale',
              referenceId:   sale.id,
              notes:         `Sale ${sale.saleNumber}`,
              createdBy:     userId,
            },
            tx,
          );

          lotRowCount++;
        }

        // Decrement location snapshot by the full item quantity (one write per item)
        await this.inventoryRepository.upsertQuantity(
          item.variantId,
          sale.sourceLocationId,
          -item.quantity,
          tx,
        );
      }

      const confirmed = await this.salesRepository.update(
        id,
        { status: SaleStatus.CONFIRMED },
        tx,
      );

      await tx.auditLog.create({
        data: {
          action: 'CONFIRM',
          resource: 'sale',
          resourceId: id,
          oldData: { status: SaleStatus.DRAFT },
          newData: { status: SaleStatus.CONFIRMED, lotRowCount },
          userId: userId ?? null,
        },
      });

      return { sale: confirmed, lotRowCount };
    }, { maxWait: 5000, timeout: 30000 });

    // ── Events (outside tx — after commit) ────────────────────
    this.eventsService.publish(
      this.eventsService.createEvent(
        'sale.confirmed',
        'Sale',
        id,
        {
          saleNumber:  salePrecheck.saleNumber,
          itemCount:   salePrecheck.items.length,
          lotRowCount: result.lotRowCount,
          totalAmount: Number(salePrecheck.totalAmount),
        },
        { userId },
      ),
    );

    this.logger.log(
      `Sale confirmed: ${salePrecheck.saleNumber} — ` +
      `${salePrecheck.items.length} item(s), ${result.lotRowCount} lot row(s)`,
      'SalesService',
    );

    return result.sale;
  }

  // ─── COMPLETE SALE ───────────────────────────────────────────

  /**
   * Complete a CONFIRMED sale — fully atomic.
   *
   * Guards:
   *   - Must be CONFIRMED
   *   - Sum of COMPLETED payment amounts must >= sale.totalAmount
   *
   * Sets status → COMPLETED and stamps completedAt.
   *
   * Concurrency:
   *   Pre-flight checks run outside the transaction for fast failure with no
   *   lock held. The transaction acquires an exclusive row lock (SELECT FOR UPDATE)
   *   on the sale before re-reading payment totals, preventing concurrent
   *   completeSale calls from racing on the same sale row.
   */
  async completeSale(id: string, userId?: string) {
    // ── Pre-flight (no lock held — fast fail) ─────────────────────────────────
    const salePrecheck = await this.salesRepository.findById(id);
    if (!salePrecheck) throw new NotFoundException('Sale', id);

    if (salePrecheck.status !== SaleStatus.CONFIRMED) {
      throw new ValidationException({
        status:
          `Cannot complete sale '${salePrecheck.saleNumber}' — must be CONFIRMED ` +
          `(current: ${salePrecheck.status})`,
      });
    }

    // ── Atomic transaction ─────────────────────────────────────────────────────
    const { updated, completedTotal, saleTotal } = await this.prisma.$transaction(
      async (tx) => {
        // Exclusive row lock — serialises concurrent completeSale calls for same sale
        await tx.$executeRaw`SELECT id FROM sales WHERE id::text = ${id} FOR UPDATE`;

        const sale = await this.salesRepository.findById(id, tx);
        if (!sale) throw new NotFoundException('Sale', id);

        if (sale.status !== SaleStatus.CONFIRMED) {
          throw new ValidationException({
            status:
              `Sale '${sale.saleNumber}' is no longer CONFIRMED ` +
              `(concurrent update detected): ${sale.status}`,
          });
        }

        const payments = await this.paymentsRepository.findBySale(id, tx);
        const innerCompletedTotal = payments
          .filter((p) => p.status === PaymentStatus.COMPLETED)
          .reduce((sum, p) => sum + Number(p.amount), 0);

        const innerSaleTotal = Number(sale.totalAmount);

        if (innerCompletedTotal < innerSaleTotal) {
          throw new ValidationException({
            payments:
              `Insufficient payment. Sale total: ${innerSaleTotal.toFixed(4)}, ` +
              `completed payments: ${innerCompletedTotal.toFixed(4)}`,
          });
        }

        const result = await this.salesRepository.update(
          id,
          { status: SaleStatus.COMPLETED, completedAt: new Date() },
          tx,
        );

        await tx.auditLog.create({
          data: {
            action:     'COMPLETE',
            resource:   'sale',
            resourceId: id,
            oldData:    { status: SaleStatus.CONFIRMED },
            newData:    { status: SaleStatus.COMPLETED, completedTotal: innerCompletedTotal, saleTotal: innerSaleTotal },
            userId:     userId ?? null,
          },
        });

        return { updated: result, completedTotal: innerCompletedTotal, saleTotal: innerSaleTotal };
      },
      { maxWait: 5000, timeout: 10000 },
    );

    // ── Post-commit: events and logging ───────────────────────────────────────
    this.eventsService.publish(
      this.eventsService.createEvent(
        'sale.completed',
        'Sale',
        id,
        { saleNumber: salePrecheck.saleNumber, totalAmount: saleTotal, completedTotal },
        { userId },
      ),
    );

    this.logger.log(
      `Sale completed: ${salePrecheck.saleNumber} — paid ${completedTotal.toFixed(4)}`,
      'SalesService',
    );

    return updated;
  }

  // ─── CANCEL SALE ─────────────────────────────────────────────

  /**
   * Cancel a DRAFT or CONFIRMED sale — fully atomic.
   *
   * DRAFT  → status change only, no inventory impact.
   * CONFIRMED → inventory reversal inside the same transaction:
   *   Per item, per non-reversal SaleItemLot:
   *     lot.remainingQuantity += lotRow.quantity    ← restore lot stock
   *     saleItemLot.create (isReversal = true)      ← write-once reversal audit row
   *     createMovement RETURN                       ← reversal movement record
   *   upsertQuantity (+item.quantity)               ← restore location snapshot
   *   sale.update → CANCELLED, cancelledAt = now()
   *   auditLog.create
   *
   * Events published after the transaction commits.
   */
  async cancelSale(id: string, userId?: string) {
    const salePrecheck = await this.salesRepository.findById(id);
    if (!salePrecheck) throw new NotFoundException('Sale', id);

    if (
      salePrecheck.status !== SaleStatus.DRAFT &&
      salePrecheck.status !== SaleStatus.CONFIRMED
    ) {
      throw new ValidationException({
        status:
          `Cannot cancel sale '${salePrecheck.saleNumber}' — ` +
          `only DRAFT or CONFIRMED sales can be cancelled (current: ${salePrecheck.status})`,
      });
    }

    const result = await this.prisma.$transaction(async (tx) => {
      await tx.$executeRaw`SELECT id FROM sales WHERE id::text = ${id} FOR UPDATE`;

      const sale = await this.salesRepository.findById(id, tx);
      if (!sale) throw new NotFoundException('Sale', id);

      if (
        sale.status !== SaleStatus.DRAFT &&
        sale.status !== SaleStatus.CONFIRMED
      ) {
        throw new ValidationException({
          status:
            `Sale '${sale.saleNumber}' can no longer be cancelled ` +
            `(concurrent update detected): ${sale.status}`,
        });
      }

      const fromStatus = sale.status;
      let reversalCount = 0;

      if (fromStatus === SaleStatus.CONFIRMED) {
        // Reverse FIFO lot consumption for every item
        for (const item of sale.items) {
          // Load the original (non-reversal) SaleItemLot rows
          const lotRows = await tx.saleItemLot.findMany({
            where: { saleItemId: item.id, isReversal: false },
          });

          let restoreQty = 0;

          for (const lotRow of lotRows) {
            // Restore lot stock (positive increment)
            await tx.lot.update({
              where: { id: lotRow.lotId },
              data:  { remainingQuantity: { increment: lotRow.quantity } },
            });

            // Write-once reversal SaleItemLot (original rows are never mutated)
            await tx.saleItemLot.create({
              data: {
                saleItemId: item.id,
                lotId:      lotRow.lotId,
                quantity:   lotRow.quantity,
                unitCost:   Number(lotRow.unitCost),
                isReversal: true,
              },
            });

            // RETURN movement — one per reversal lot row
            await this.inventoryRepository.createMovement(
              {
                variantId:     item.variantId,
                locationId:    sale.sourceLocationId,
                lotId:         lotRow.lotId,
                type:          InventoryMovementType.RETURN,
                quantity:      lotRow.quantity,
                referenceType: 'sale',
                referenceId:   sale.id,
                notes:         `Cancellation of sale ${sale.saleNumber}`,
                createdBy:     userId,
              },
              tx,
            );

            restoreQty  += lotRow.quantity;
            reversalCount++;
          }

          // Restore inventory snapshot for this location (one write per item)
          if (restoreQty > 0) {
            await this.inventoryRepository.upsertQuantity(
              item.variantId,
              sale.sourceLocationId,
              restoreQty,
              tx,
            );
          }
        }
      }

      const cancelled = await this.salesRepository.update(
        id,
        { status: SaleStatus.CANCELLED, cancelledAt: new Date() },
        tx,
      );

      await tx.auditLog.create({
        data: {
          action: 'CANCEL',
          resource: 'sale',
          resourceId: id,
          oldData: { status: fromStatus },
          newData: { status: SaleStatus.CANCELLED, reversalCount },
          userId: userId ?? null,
        },
      });

      return { sale: cancelled, fromStatus, reversalCount };
    }, { maxWait: 5000, timeout: 30000 });

    this.eventsService.publish(
      this.eventsService.createEvent(
        'sale.cancelled',
        'Sale',
        id,
        {
          saleNumber:    salePrecheck.saleNumber,
          fromStatus:    result.fromStatus,
          reversalCount: result.reversalCount,
        },
        { userId },
      ),
    );

    this.logger.log(
      `Sale cancelled: ${salePrecheck.saleNumber} (was ${result.fromStatus}) — ` +
      `${result.reversalCount} reversal row(s)`,
      'SalesService',
    );

    return result.sale;
  }

  // ─── FIFO ENGINE (transaction-aware) ─────────────────────────

  /**
   * Consume totalQty from the oldest available lots for a variant (FIFO), inside a
   * Prisma transaction.
   *
   * This is structurally identical to InventoryService.consumeFIFOInTx — it reuses
   * the same two repository primitives:
   *   - LotsRepository.findFIFOLots()     — SELECT … FOR UPDATE (row-level lock)
   *   - LotsRepository.decrementRemaining() — atomic decrement per lot
   *
   * The FOR UPDATE in findFIFOLots serialises concurrent confirmSale calls that
   * target the same variant: the second transaction blocks until the first commits
   * or rolls back, then re-reads the already-decremented remainingQuantity values.
   * The DB CHECK constraint (remainingQuantity >= 0) is the final safety net.
   *
   * Must be called inside a this.prisma.$transaction block.
   */
  private async consumeItemFIFO(
    variantId: string,
    totalQty:  number,
    tx:        Tx,
  ): Promise<Array<{ lotId: string; lotCode: string; consumed: number; unitCost: string }>> {
    const lots = await this.lotsRepository.findFIFOLots(variantId, tx);

    if (lots.length === 0) {
      throw new ValidationException({
        quantity: `No lots with available stock found for variant ${variantId}`,
      });
    }

    const totalAvailable = lots.reduce((sum, l) => sum + l.remainingQuantity, 0);
    if (totalAvailable < totalQty) {
      throw new ValidationException({
        quantity:
          `Insufficient lot stock for variant ${variantId}. ` +
          `Available across all lots: ${totalAvailable}, required: ${totalQty}`,
      });
    }

    const consumed: Array<{ lotId: string; lotCode: string; consumed: number; unitCost: string }> = [];
    let remaining = totalQty;

    for (const lot of lots) {
      if (remaining <= 0) break;
      const take = Math.min(lot.remainingQuantity, remaining);
      await this.lotsRepository.decrementRemaining(lot.id, take, tx);
      consumed.push({
        lotId:    lot.id,
        lotCode:  lot.lotCode,
        consumed: take,
        unitCost: lot.unitCost.toString(),
      });
      remaining -= take;
    }

    return consumed;
  }
}
