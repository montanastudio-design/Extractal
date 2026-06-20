import { Injectable } from '@nestjs/common';
import { InventoryMovementType } from '@prisma/client';
import { LotsRepository } from './lots.repository';
import { InventoryRepository } from '../inventory/inventory.repository';
import { EventsService } from '../events/events.service';
import { PrismaService } from '../database/prisma.service';
import { ReceiveLotDto } from './dto/receive-lot.dto';
import { QueryLotDto } from './dto/query-lot.dto';
import { LoggingService } from '../logging/logging.service';
import {
  NotFoundException,
  ConflictException,
  ValidationException,
} from '../common/exceptions/business.exception';

@Injectable()
export class LotsService {
  constructor(
    private readonly lotsRepository: LotsRepository,
    private readonly inventoryRepository: InventoryRepository,
    private readonly eventsService: EventsService,
    private readonly prisma: PrismaService,
    private readonly logger: LoggingService,
  ) {}

  async findAll(query: QueryLotDto) {
    return this.lotsRepository.findAll(query);
  }

  async findById(id: string) {
    const lot = await this.lotsRepository.findById(id);
    if (!lot) throw new NotFoundException('Lot', id);
    return lot;
  }

  async findByVariant(variantId: string) {
    return this.lotsRepository.findByVariant(variantId);
  }

  /**
   * Receive inventory: create Lot + InventoryMovement(RECEIPT) + update Inventory snapshot.
   * This is the only way new inventory enters the system.
   */
  async receive(dto: ReceiveLotDto, userId?: string) {
    // Validate variant exists
    const variant = await this.prisma.productVariant.findUnique({ where: { id: dto.variantId } });
    if (!variant) throw new NotFoundException('ProductVariant', dto.variantId);

    // Validate location exists
    const location = await this.prisma.location.findUnique({ where: { id: dto.locationId } });
    if (!location) throw new NotFoundException('Location', dto.locationId);

    // Ensure lot code is unique
    const existing = await this.lotsRepository.findByCode(dto.lotCode);
    if (existing) {
      throw new ConflictException(`Lot with code '${dto.lotCode.toUpperCase()}' already exists`);
    }

    // Create lot
    const lot = await this.lotsRepository.create({
      variantId: dto.variantId,
      lotCode: dto.lotCode,
      supplierReference: dto.supplierReference,
      receivedAt: new Date(dto.receivedAt),
      unitCost: dto.unitCost,
      initialQuantity: dto.quantity,
      notes: dto.notes,
    });

    // Create RECEIPT movement (one per lot received)
    await this.inventoryRepository.createMovement({
      variantId: dto.variantId,
      locationId: dto.locationId,
      lotId: lot.id,
      type: InventoryMovementType.RECEIPT,
      quantity: dto.quantity,
      notes: dto.notes,
      createdBy: userId,
    });

    // Update inventory snapshot
    await this.inventoryRepository.upsertQuantity(dto.variantId, dto.locationId, dto.quantity);

    // Audit
    await this.prisma.auditLog.create({
      data: {
        action: 'RECEIVE',
        resource: 'lot',
        resourceId: lot.id,
        newData: JSON.parse(JSON.stringify(lot)),
        userId: userId ?? null,
      },
    });

    // Event
    this.eventsService.publish(
      this.eventsService.createEvent('lot.created', 'Lot', lot.id, {
        lotCode: lot.lotCode,
        variantId: lot.variantId,
        locationId: dto.locationId,
        quantity: dto.quantity,
        unitCost: dto.unitCost,
      }, { userId }),
    );

    // inventory.received event
    this.eventsService.publish(
      this.eventsService.createEvent('inventory.received', 'Inventory', lot.id, {
        variantId: dto.variantId,
        locationId: dto.locationId,
        lotId: lot.id,
        quantity: dto.quantity,
      }, { userId }),
    );

    this.logger.log(
      `Lot received: ${lot.lotCode} — ${dto.quantity} units of variant ${dto.variantId} at location ${dto.locationId}`,
      'LotsService',
    );

    return lot;
  }
}
