import { Injectable } from '@nestjs/common';
import { InventoryMovementType } from '@prisma/client';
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

  /**
   * Positive adjustment: increases stock without requiring a lot.
   * Creates ADJUSTMENT_POSITIVE movement + updates inventory snapshot.
   *
   * Negative adjustment: decreases stock via FIFO lot consumption.
   * Creates one ADJUSTMENT_NEGATIVE movement per lot consumed.
   */
  async adjust(dto: AdjustInventoryDto, userId?: string) {
    await this.validateVariantAndLocation(dto.variantId, dto.locationId);

    if (dto.direction === AdjustmentDirection.POSITIVE) {
      return this.adjustPositive(dto, userId);
    }
    return this.adjustNegative(dto, userId);
  }

  private async adjustPositive(dto: AdjustInventoryDto, userId?: string) {
    // Create movement
    const movement = await this.inventoryRepository.createMovement({
      variantId: dto.variantId,
      locationId: dto.locationId,
      type: InventoryMovementType.ADJUSTMENT_POSITIVE,
      quantity: dto.quantity,
      notes: dto.notes,
      createdBy: userId,
    });

    // Update snapshot
    await this.inventoryRepository.upsertQuantity(dto.variantId, dto.locationId, dto.quantity);

    await this.auditAdjustment('ADJUSTMENT_POSITIVE', dto, userId);
    this.eventsService.publish(
      this.eventsService.createEvent('inventory.adjusted', 'Inventory', movement.id, {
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

    return {
      movements: [movement],
      newQuantity: await this.inventoryRepository.getQuantity(dto.variantId, dto.locationId),
    };
  }

  private async adjustNegative(dto: AdjustInventoryDto, userId?: string) {
    const currentQty = await this.inventoryRepository.getQuantity(dto.variantId, dto.locationId);
    if (currentQty < dto.quantity) {
      throw new ValidationException({
        quantity: `Insufficient stock. Available: ${currentQty}, requested: ${dto.quantity}`,
      });
    }

    const consumed = await this.consumeFIFO(dto.variantId, dto.quantity);

    // Create one movement per lot consumed
    const movements = await Promise.all(
      consumed.map((c) =>
        this.inventoryRepository.createMovement({
          variantId: dto.variantId,
          locationId: dto.locationId,
          lotId: c.lotId,
          type: InventoryMovementType.ADJUSTMENT_NEGATIVE,
          quantity: c.consumed,
          notes: dto.notes,
          createdBy: userId,
        }),
      ),
    );

    // Update snapshot
    await this.inventoryRepository.upsertQuantity(dto.variantId, dto.locationId, -dto.quantity);

    await this.auditAdjustment('ADJUSTMENT_NEGATIVE', dto, userId);
    this.eventsService.publish(
      this.eventsService.createEvent('inventory.adjusted', 'Inventory', movements[0].id, {
        variantId: dto.variantId,
        locationId: dto.locationId,
        direction: 'NEGATIVE',
        quantity: dto.quantity,
        lotsConsumed: consumed.length,
      }, { userId }),
    );

    this.logger.log(
      `Negative adjustment: -${dto.quantity} of variant ${dto.variantId} across ${consumed.length} lot(s) (FIFO)`,
      'InventoryService',
    );

    return {
      movements,
      lotsConsumed: consumed,
      newQuantity: await this.inventoryRepository.getQuantity(dto.variantId, dto.locationId),
    };
  }

  // ─── DAMAGE ─────────────────────────────────────────────────

  /**
   * Register damaged inventory: FIFO lot consumption + DAMAGE movements.
   * Reduces inventory snapshot. Creates audit trail per lot consumed.
   */
  async registerDamage(dto: DamageInventoryDto, userId?: string) {
    await this.validateVariantAndLocation(dto.variantId, dto.locationId);

    const currentQty = await this.inventoryRepository.getQuantity(dto.variantId, dto.locationId);
    if (currentQty < dto.quantity) {
      throw new ValidationException({
        quantity: `Insufficient stock to register damage. Available: ${currentQty}, reported damage: ${dto.quantity}`,
      });
    }

    const consumed = await this.consumeFIFO(dto.variantId, dto.quantity);

    const movements = await Promise.all(
      consumed.map((c) =>
        this.inventoryRepository.createMovement({
          variantId: dto.variantId,
          locationId: dto.locationId,
          lotId: c.lotId,
          type: InventoryMovementType.DAMAGE,
          quantity: c.consumed,
          notes: dto.notes,
          createdBy: userId,
        }),
      ),
    );

    await this.inventoryRepository.upsertQuantity(dto.variantId, dto.locationId, -dto.quantity);

    // Audit
    await this.prisma.auditLog.create({
      data: {
        action: 'DAMAGE',
        resource: 'inventory',
        resourceId: `${dto.variantId}:${dto.locationId}`,
        newData: JSON.parse(JSON.stringify({ ...dto, lotsConsumed: consumed })),
        userId: userId ?? null,
      },
    });

    this.eventsService.publish(
      this.eventsService.createEvent('inventory.damaged', 'Inventory', movements[0].id, {
        variantId: dto.variantId,
        locationId: dto.locationId,
        quantity: dto.quantity,
        lotsConsumed: consumed.length,
        notes: dto.notes,
      }, { userId }),
    );

    this.logger.log(
      `Damage registered: ${dto.quantity} units of variant ${dto.variantId} — ${dto.notes}`,
      'InventoryService',
    );

    return {
      movements,
      lotsConsumed: consumed,
      newQuantity: await this.inventoryRepository.getQuantity(dto.variantId, dto.locationId),
    };
  }

  // ─── FIFO ENGINE ─────────────────────────────────────────────

  /**
   * Consume `totalQty` units from the oldest available lots for a variant (FIFO).
   * Decrements remainingQuantity on each lot consumed.
   * Returns the list of lots consumed and how many units were taken from each.
   */
  private async consumeFIFO(
    variantId: string,
    totalQty: number,
  ): Promise<Array<{ lotId: string; lotCode: string; consumed: number; unitCost: string }>> {
    const lots = await this.lotsRepository.findFIFOLots(variantId);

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
      await this.lotsRepository.decrementRemaining(lot.id, take);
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

  private async auditAdjustment(action: string, dto: AdjustInventoryDto, userId?: string) {
    await this.prisma.auditLog.create({
      data: {
        action,
        resource: 'inventory',
        resourceId: `${dto.variantId}:${dto.locationId}`,
        newData: JSON.parse(JSON.stringify(dto)),
        userId: userId ?? null,
      },
    });
  }
}
