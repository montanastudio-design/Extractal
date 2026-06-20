import { Injectable } from '@nestjs/common';
import { InventoryMovementType, Prisma } from '@prisma/client';
import { InventoryRepository } from './inventory.repository';
import { LotsRepository } from '../lots/lots.repository';
import { EventsService } from '../events/events.service';
import { PrismaService } from '../database/prisma.service';
import { AdjustInventoryDto, AdjustmentDirection } from './dto/adjust-inventory.dto';
import { DamageInventoryDto } from './dto/damage-inventory.dto';
import { QueryInventoryDto } from './dto/query-inventory.dto';
import { QueryMovementDto } from './dto/query-movement.dto';
import { LoggingService } from '../logging/logging.service';
import {
  NotFoundException,
  ValidationException,
} from '../common/exceptions/business.exception';

type Tx = Prisma.TransactionClient;

@Injectable()
export class InventoryService {
  constructor(
    private readonly inventoryRepository: InventoryRepository,
    private readonly lotsRepository: LotsRepository,
    private readonly eventsService: EventsService,
    private readonly prisma: PrismaService,
    private readonly logger: LoggingService,
  ) {}

  // ─── QUERIES ────────────────────────────────────────────────

  async findAll(query: QueryInventoryDto) {
    return this.inventoryRepository.findAll(query);
  }

  async findMovements(query: QueryMovementDto) {
    return this.inventoryRepository.findMovements(query);
  }

  // ─── ADJUSTMENTS ────────────────────────────────────────────

  async adjust(dto: AdjustInventoryDto, userId?: string) {
    await this.validateVariantAndLocation(dto.variantId, dto.locationId);

    if (dto.direction === AdjustmentDirection.POSITIVE) {
      return this.adjustPositive(dto, userId);
    }
    return this.adjustNegative(dto, userId);
  }

  /**
   * Positive adjustment — atomic: movement + snapshot + audit.
   */
  private async adjustPositive(dto: AdjustInventoryDto, userId?: string) {
    const result = await this.prisma.$transaction(async (tx) => {
      const movement = await this.inventoryRepository.createMovement(
        {
          variantId: dto.variantId,
          locationId: dto.locationId,
          type: InventoryMovementType.ADJUSTMENT_POSITIVE,
          quantity: dto.quantity,
          notes: dto.notes,
          createdBy: userId,
        },
        tx,
      );

      await this.inventoryRepository.upsertQuantity(dto.variantId, dto.locationId, dto.quantity, tx);

      await tx.auditLog.create({
        data: {
          action: 'ADJUSTMENT_POSITIVE',
          resource: 'inventory',
          resourceId: `${dto.variantId}:${dto.locationId}`,
          newData: JSON.parse(JSON.stringify(dto)),
          userId: userId ?? null,
        },
      });

      const newQuantity = await this.inventoryRepository.getQuantity(dto.variantId, dto.locationId, tx);
      return { movement, newQuantity };
    }, { timeout: 10000 });

    this.eventsService.publish(
      this.eventsService.createEvent('inventory.adjusted', 'Inventory', result.movement.id, {
        variantId: dto.variantId,
        locationId: dto.locationId,
        direction: 'POSITIVE',
        quantity: dto.quantity,
      }, { userId }),
    );

    this.logger.log(
      `Positive adjustment: +${dto.quantity} of variant ${dto.variantId} at location ${dto.locationId}`,
      'InventoryService',
    );

    return { movements: [result.movement], newQuantity: result.newQuantity };
  }

  /**
   * Negative adjustment — atomic: FIFO lot consumption + movements + snapshot + audit.
   * No lot may be consumed without a corresponding movement record.
   */
  private async adjustNegative(dto: AdjustInventoryDto, userId?: string) {
    // Pre-flight stock check (outside tx — fast fail)
    const currentQty = await this.inventoryRepository.getQuantity(dto.variantId, dto.locationId);
    if (currentQty < dto.quantity) {
      throw new ValidationException({
        quantity: `Insufficient stock. Available: ${currentQty}, requested: ${dto.quantity}`,
      });
    }

    const result = await this.prisma.$transaction(async (tx) => {
      // Re-check inside transaction — locks current snapshot, prevents race with concurrent adjustments
      const lockedQty = await this.inventoryRepository.getQuantity(dto.variantId, dto.locationId, tx);
      if (lockedQty < dto.quantity) {
        throw new ValidationException({
          quantity: `Insufficient stock (concurrent update detected). Available: ${lockedQty}, requested: ${dto.quantity}`,
        });
      }

      const consumed = await this.consumeFIFOInTx(dto.variantId, dto.quantity, tx);

      // Sequential creation — no Promise.all across tx boundary
      const movements: Awaited<ReturnType<typeof this.inventoryRepository.createMovement>>[] = [];
      for (const c of consumed) {
        const m = await this.inventoryRepository.createMovement(
          {
            variantId: dto.variantId,
            locationId: dto.locationId,
            lotId: c.lotId,
            type: InventoryMovementType.ADJUSTMENT_NEGATIVE,
            quantity: c.consumed,
            notes: dto.notes,
            createdBy: userId,
          },
          tx,
        );
        movements.push(m);
      }

      await this.inventoryRepository.upsertQuantity(dto.variantId, dto.locationId, -dto.quantity, tx);

      await tx.auditLog.create({
        data: {
          action: 'ADJUSTMENT_NEGATIVE',
          resource: 'inventory',
          resourceId: `${dto.variantId}:${dto.locationId}`,
          newData: JSON.parse(JSON.stringify({ ...dto, lotsConsumed: consumed })),
          userId: userId ?? null,
        },
      });

      const newQuantity = await this.inventoryRepository.getQuantity(dto.variantId, dto.locationId, tx);
      return { movements, lotsConsumed: consumed, newQuantity };
    }, { timeout: 15000 });

    this.eventsService.publish(
      this.eventsService.createEvent('inventory.adjusted', 'Inventory', result.movements[0].id, {
        variantId: dto.variantId,
        locationId: dto.locationId,
        direction: 'NEGATIVE',
        quantity: dto.quantity,
        lotsConsumed: result.lotsConsumed.length,
      }, { userId }),
    );

    this.logger.log(
      `Negative adjustment: -${dto.quantity} of variant ${dto.variantId} across ${result.lotsConsumed.length} lot(s) (FIFO)`,
      'InventoryService',
    );

    return result;
  }

  // ─── DAMAGE ─────────────────────────────────────────────────

  /**
   * Register damage — atomic: FIFO consumption + DAMAGE movements + snapshot + audit.
   */
  async registerDamage(dto: DamageInventoryDto, userId?: string) {
    await this.validateVariantAndLocation(dto.variantId, dto.locationId);

    // Pre-flight stock check (outside tx — fast fail)
    const currentQty = await this.inventoryRepository.getQuantity(dto.variantId, dto.locationId);
    if (currentQty < dto.quantity) {
      throw new ValidationException({
        quantity: `Insufficient stock to register damage. Available: ${currentQty}, reported damage: ${dto.quantity}`,
      });
    }

    const result = await this.prisma.$transaction(async (tx) => {
      const consumed = await this.consumeFIFOInTx(dto.variantId, dto.quantity, tx);

      const movements: Awaited<ReturnType<typeof this.inventoryRepository.createMovement>>[] = [];
      for (const c of consumed) {
        const m = await this.inventoryRepository.createMovement(
          {
            variantId: dto.variantId,
            locationId: dto.locationId,
            lotId: c.lotId,
            type: InventoryMovementType.DAMAGE,
            quantity: c.consumed,
            notes: dto.notes,
            createdBy: userId,
          },
          tx,
        );
        movements.push(m);
      }

      await this.inventoryRepository.upsertQuantity(dto.variantId, dto.locationId, -dto.quantity, tx);

      await tx.auditLog.create({
        data: {
          action: 'DAMAGE',
          resource: 'inventory',
          resourceId: `${dto.variantId}:${dto.locationId}`,
          newData: JSON.parse(JSON.stringify({ ...dto, lotsConsumed: consumed })),
          userId: userId ?? null,
        },
      });

      const newQuantity = await this.inventoryRepository.getQuantity(dto.variantId, dto.locationId, tx);
      return { movements, lotsConsumed: consumed, newQuantity };
    }, { timeout: 15000 });

    this.eventsService.publish(
      this.eventsService.createEvent('inventory.damaged', 'Inventory', result.movements[0].id, {
        variantId: dto.variantId,
        locationId: dto.locationId,
        quantity: dto.quantity,
        lotsConsumed: result.lotsConsumed.length,
        notes: dto.notes,
      }, { userId }),
    );

    this.logger.log(
      `Damage registered: ${dto.quantity} units of variant ${dto.variantId} — ${dto.notes}`,
      'InventoryService',
    );

    return result;
  }

  // ─── FIFO ENGINE (transaction-aware) ─────────────────────────

  /**
   * Consume totalQty from oldest available lots using FIFO, inside a transaction.
   * All lot decrements use the same tx client — atomically fails together.
   * The DB CHECK constraint (remaining_quantity >= 0) prevents negative lots
   * even under concurrent access that races past application-level validation.
   */
  private async consumeFIFOInTx(
    variantId: string,
    totalQty: number,
    tx: Tx,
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
        quantity: `Insufficient lot stock. Available across all lots: ${totalAvailable}, requested: ${totalQty}`,
      });
    }

    const consumed: Array<{ lotId: string; lotCode: string; consumed: number; unitCost: string }> = [];
    let remaining = totalQty;

    for (const lot of lots) {
      if (remaining <= 0) break;
      const take = Math.min(lot.remainingQuantity, remaining);
      await this.lotsRepository.decrementRemaining(lot.id, take, tx);
      consumed.push({
        lotId: lot.id,
        lotCode: lot.lotCode,
        consumed: take,
        unitCost: lot.unitCost.toString(),
      });
      remaining -= take;
    }

    return consumed;
  }

  // ─── HELPERS ────────────────────────────────────────────────

  private async validateVariantAndLocation(variantId: string, locationId: string) {
    const [variant, location] = await Promise.all([
      this.prisma.productVariant.findUnique({ where: { id: variantId } }),
      this.prisma.location.findUnique({ where: { id: locationId } }),
    ]);
    if (!variant) throw new NotFoundException('ProductVariant', variantId);
    if (!location) throw new NotFoundException('Location', locationId);
  }
}
