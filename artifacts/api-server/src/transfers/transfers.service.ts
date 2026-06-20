import { Injectable } from '@nestjs/common';
import { InventoryMovementType, TransferStatus } from '@prisma/client';
import { TransfersRepository } from './transfers.repository';
import { LotsRepository } from '../lots/lots.repository';
import { InventoryRepository } from '../inventory/inventory.repository';
import { EventsService } from '../events/events.service';
import { PrismaService } from '../database/prisma.service';
import { LoggingService } from '../logging/logging.service';
import { CreateTransferDto } from './dto/create-transfer.dto';
import { QueryTransferDto } from './dto/query-transfer.dto';
import {
  NotFoundException,
  ValidationException,
} from '../common/exceptions/business.exception';

@Injectable()
export class TransfersService {
  constructor(
    private readonly transfersRepository: TransfersRepository,
    private readonly lotsRepository: LotsRepository,
    private readonly inventoryRepository: InventoryRepository,
    private readonly eventsService: EventsService,
    private readonly prisma: PrismaService,
    private readonly logger: LoggingService,
  ) {}

  // ─── QUERIES ────────────────────────────────────────────────

  async findAll(query: QueryTransferDto) {
    return this.transfersRepository.findAll(query);
  }

  async findById(id: string) {
    const transfer = await this.transfersRepository.findById(id);
    if (!transfer) throw new NotFoundException('Transfer', id);
    return transfer;
  }

  // ─── CREATE ─────────────────────────────────────────────────

  async create(dto: CreateTransferDto, userId?: string) {
    // Rule 1: source and destination must differ
    if (dto.sourceLocationId === dto.destinationLocationId) {
      throw new ValidationException({
        destinationLocationId: 'Source and destination locations cannot be the same',
      });
    }

    // Validate locations exist
    const [sourceLoc, destLoc] = await Promise.all([
      this.prisma.location.findUnique({ where: { id: dto.sourceLocationId } }),
      this.prisma.location.findUnique({ where: { id: dto.destinationLocationId } }),
    ]);
    if (!sourceLoc) throw new NotFoundException('Location (source)', dto.sourceLocationId);
    if (!destLoc) throw new NotFoundException('Location (destination)', dto.destinationLocationId);

    // Validate all variants exist
    await Promise.all(
      dto.items.map(async (item) => {
        const variant = await this.prisma.productVariant.findUnique({ where: { id: item.variantId } });
        if (!variant) throw new NotFoundException('ProductVariant', item.variantId);
      }),
    );

    if (!dto.items || dto.items.length === 0) {
      throw new ValidationException({ items: 'Transfer must have at least one item' });
    }

    const transferNumber = await this.transfersRepository.generateTransferNumber();

    const transfer = await this.transfersRepository.create({
      transferNumber,
      sourceLocationId: dto.sourceLocationId,
      destinationLocationId: dto.destinationLocationId,
      transferDate: new Date(dto.transferDate),
      notes: dto.notes,
      createdBy: userId,
      items: dto.items,
    });

    await this.audit('TRANSFER_CREATE', 'transfer', transfer.id, null, { transferNumber, status: transfer.status }, userId);

    this.eventsService.publish(
      this.eventsService.createEvent('transfer.created', 'Transfer', transfer.id, {
        transferNumber,
        sourceLocationId: dto.sourceLocationId,
        destinationLocationId: dto.destinationLocationId,
        itemCount: transfer.items.length,
      }, { userId }),
    );

    this.logger.log(`Transfer created: ${transferNumber} — ${transfer.items.length} item(s)`, 'TransfersService');
    return transfer;
  }

  // ─── APPROVE ─────────────────────────────────────────────────

  async approve(id: string, userId?: string) {
    const transfer = await this.transfersRepository.findById(id);
    if (!transfer) throw new NotFoundException('Transfer', id);

    // Rule 2: can only approve from DRAFT
    if (transfer.status !== TransferStatus.DRAFT) {
      throw new ValidationException({
        status: `Cannot approve a transfer in '${transfer.status}' status. Only DRAFT transfers can be approved.`,
      });
    }

    const updated = await this.transfersRepository.updateStatus(id, TransferStatus.APPROVED);

    await this.audit('TRANSFER_APPROVE', 'transfer', id, { status: transfer.status }, { status: TransferStatus.APPROVED }, userId);

    this.eventsService.publish(
      this.eventsService.createEvent('transfer.approved', 'Transfer', id, {
        transferNumber: transfer.transferNumber,
      }, { userId }),
    );

    this.logger.log(`Transfer approved: ${transfer.transferNumber}`, 'TransfersService');
    return updated;
  }

  // ─── SHIP ─────────────────────────────────────────────────────

  /**
   * Ship a transfer: consume FIFO lots at source, create TRANSFER_OUT movements,
   * reduce source inventory snapshots, set status = IN_TRANSIT.
   * Stock validation happens here — stock must exist at source location.
   */
  async ship(id: string, userId?: string) {
    const transfer = await this.transfersRepository.findById(id);
    if (!transfer) throw new NotFoundException('Transfer', id);

    // Rule 3: can only ship from APPROVED
    if (transfer.status !== TransferStatus.APPROVED) {
      throw new ValidationException({
        status: `Cannot ship a transfer in '${transfer.status}' status. Only APPROVED transfers can be shipped.`,
      });
    }

    // Rule 6: validate all items have sufficient stock at source BEFORE touching anything
    for (const item of transfer.items) {
      const currentQty = await this.inventoryRepository.getQuantity(
        item.variantId,
        transfer.sourceLocationId,
      );
      if (currentQty < item.quantity) {
        throw new ValidationException({
          [`item.${item.variantId}`]:
            `Insufficient stock at source location for variant '${item.variant.code}'. ` +
            `Available: ${currentQty}, required: ${item.quantity}`,
        });
      }
    }

    // Process each item: FIFO consume lots + TRANSFER_OUT movement + reduce source inventory
    for (const item of transfer.items) {
      const lots = await this.lotsRepository.findFIFOLots(item.variantId);

      let remaining = item.quantity;
      for (const lot of lots) {
        if (remaining <= 0) break;
        const consume = Math.min(lot.remainingQuantity, remaining);
        await this.lotsRepository.decrementRemaining(lot.id, consume);

        await this.inventoryRepository.createMovement({
          variantId: item.variantId,
          locationId: transfer.sourceLocationId,
          lotId: lot.id,
          type: InventoryMovementType.TRANSFER_OUT,
          quantity: consume,
          referenceType: 'Transfer',
          referenceId: id,
          notes: `Transfer ${transfer.transferNumber} — shipped from ${transfer.sourceLocation.code}`,
          createdBy: userId,
        });

        remaining -= consume;
      }

      // Reduce source inventory snapshot
      await this.inventoryRepository.upsertQuantity(
        item.variantId,
        transfer.sourceLocationId,
        -item.quantity,
      );
    }

    const updated = await this.transfersRepository.updateStatus(id, TransferStatus.IN_TRANSIT);

    await this.audit('TRANSFER_SHIP', 'transfer', id, { status: transfer.status }, { status: TransferStatus.IN_TRANSIT }, userId);

    this.eventsService.publish(
      this.eventsService.createEvent('transfer.shipped', 'Transfer', id, {
        transferNumber: transfer.transferNumber,
        itemCount: transfer.items.length,
      }, { userId }),
    );

    this.logger.log(`Transfer shipped: ${transfer.transferNumber} — now IN_TRANSIT`, 'TransfersService');
    return updated;
  }

  // ─── RECEIVE ─────────────────────────────────────────────────

  /**
   * Receive a transfer at destination: create TRANSFER_IN movements,
   * increase destination inventory snapshots. No new lots created.
   * Lots already exist — only inventory location changes.
   */
  async receive(id: string, userId?: string) {
    const transfer = await this.transfersRepository.findById(id);
    if (!transfer) throw new NotFoundException('Transfer', id);

    // Rule 4: can only receive from IN_TRANSIT
    if (transfer.status !== TransferStatus.IN_TRANSIT) {
      throw new ValidationException({
        status: `Cannot receive a transfer in '${transfer.status}' status. Only IN_TRANSIT transfers can be received.`,
      });
    }

    // Process each item: TRANSFER_IN movement + increase destination inventory
    for (const item of transfer.items) {
      await this.inventoryRepository.createMovement({
        variantId: item.variantId,
        locationId: transfer.destinationLocationId,
        type: InventoryMovementType.TRANSFER_IN,
        quantity: item.quantity,
        referenceType: 'Transfer',
        referenceId: id,
        notes: `Transfer ${transfer.transferNumber} — received at ${transfer.destinationLocation.code}`,
        createdBy: userId,
      });

      // Increase destination inventory snapshot
      await this.inventoryRepository.upsertQuantity(
        item.variantId,
        transfer.destinationLocationId,
        item.quantity,
      );
    }

    // Mark all items as fully received
    await this.transfersRepository.markAllItemsReceived(id);

    const updated = await this.transfersRepository.updateStatus(id, TransferStatus.RECEIVED);

    await this.audit('TRANSFER_RECEIVE', 'transfer', id, { status: transfer.status }, { status: TransferStatus.RECEIVED }, userId);

    this.eventsService.publish(
      this.eventsService.createEvent('transfer.received', 'Transfer', id, {
        transferNumber: transfer.transferNumber,
        destinationLocationId: transfer.destinationLocationId,
      }, { userId }),
    );

    this.logger.log(`Transfer received: ${transfer.transferNumber} — RECEIVED at ${transfer.destinationLocation.code}`, 'TransfersService');
    return updated;
  }

  // ─── CANCEL ──────────────────────────────────────────────────

  /**
   * Cancel a transfer. Only allowed for DRAFT or APPROVED status (Rule 5: before shipment).
   */
  async cancel(id: string, userId?: string) {
    const transfer = await this.transfersRepository.findById(id);
    if (!transfer) throw new NotFoundException('Transfer', id);

    if (
      transfer.status !== TransferStatus.DRAFT &&
      transfer.status !== TransferStatus.APPROVED
    ) {
      throw new ValidationException({
        status: `Cannot cancel a transfer in '${transfer.status}' status. Only DRAFT or APPROVED transfers can be cancelled.`,
      });
    }

    const updated = await this.transfersRepository.updateStatus(id, TransferStatus.CANCELLED);

    await this.audit('TRANSFER_CANCEL', 'transfer', id, { status: transfer.status }, { status: TransferStatus.CANCELLED }, userId);

    this.eventsService.publish(
      this.eventsService.createEvent('transfer.cancelled', 'Transfer', id, {
        transferNumber: transfer.transferNumber,
      }, { userId }),
    );

    this.logger.log(`Transfer cancelled: ${transfer.transferNumber}`, 'TransfersService');
    return updated;
  }

  // ─── HELPERS ────────────────────────────────────────────────

  private async audit(
    action: string,
    resource: string,
    resourceId: string,
    oldData: object | null,
    newData: object,
    userId?: string,
  ) {
    await this.prisma.auditLog.create({
      data: {
        action,
        resource,
        resourceId,
        oldData: oldData ? JSON.parse(JSON.stringify(oldData)) : undefined,
        newData: JSON.parse(JSON.stringify(newData)),
        userId: userId ?? null,
      },
    });
  }
}
