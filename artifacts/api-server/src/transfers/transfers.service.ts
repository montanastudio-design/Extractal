import { Injectable } from '@nestjs/common';
import { InventoryMovementType, Prisma, TransferStatus } from '@prisma/client';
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

type Tx = Prisma.TransactionClient;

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
    if (dto.sourceLocationId === dto.destinationLocationId) {
      throw new ValidationException({
        destinationLocationId: 'Source and destination locations cannot be the same',
      });
    }

    const [sourceLoc, destLoc] = await Promise.all([
      this.prisma.location.findUnique({ where: { id: dto.sourceLocationId } }),
      this.prisma.location.findUnique({ where: { id: dto.destinationLocationId } }),
    ]);
    if (!sourceLoc) throw new NotFoundException('Location (source)', dto.sourceLocationId);
    if (!destLoc) throw new NotFoundException('Location (destination)', dto.destinationLocationId);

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

    await this.prisma.auditLog.create({
      data: {
        action: 'TRANSFER_CREATE',
        resource: 'transfer',
        resourceId: transfer.id,
        newData: { transferNumber, status: transfer.status },
        userId: userId ?? null,
      },
    });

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

    if (transfer.status !== TransferStatus.DRAFT) {
      throw new ValidationException({
        status: `Cannot approve a transfer in '${transfer.status}' status. Only DRAFT transfers can be approved.`,
      });
    }

    const updated = await this.transfersRepository.updateStatus(id, TransferStatus.APPROVED);

    await this.prisma.auditLog.create({
      data: {
        action: 'TRANSFER_APPROVE',
        resource: 'transfer',
        resourceId: id,
        oldData: { status: transfer.status },
        newData: { status: TransferStatus.APPROVED },
        userId: userId ?? null,
      },
    });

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
   * Ship a transfer — fully atomic.
   *
   * Transaction scope:
   *   SELECT transfer FOR UPDATE          ← row lock prevents duplicate concurrent ships
   *   Re-validate status post-lock        ← catches concurrent approval/cancellation
   *   Per item: stock validation          ← inside tx, consistent read
   *   Per item: FIFO lot consumption      ← decrementRemaining (tx)
   *   Per item: TRANSFER_OUT movement     ← createMovement (tx)
   *   Per item: source inventory decrement ← upsertQuantity (tx)
   *   updateStatus → IN_TRANSIT          ← (tx)
   *   AuditLog                            ← (tx)
   *
   * DB CHECK (remaining_quantity >= 0) is the final safety net for concurrent FIFO races.
   */
  async ship(id: string, userId?: string) {
    // Pre-flight: fail fast without holding a lock
    const transferPre = await this.transfersRepository.findById(id);
    if (!transferPre) throw new NotFoundException('Transfer', id);

    if (transferPre.status !== TransferStatus.APPROVED) {
      throw new ValidationException({
        status: `Cannot ship a transfer in '${transferPre.status}' status. Only APPROVED transfers can be shipped.`,
      });
    }

    // Stock validation before opening the tx (fast fail, no lock needed)
    for (const item of transferPre.items) {
      const currentQty = await this.inventoryRepository.getQuantity(
        item.variantId,
        transferPre.sourceLocationId,
      );
      if (currentQty < item.quantity) {
        throw new ValidationException({
          [`item.${item.variantId}`]:
            `Insufficient stock at source for variant '${item.variant.code}'. ` +
            `Available: ${currentQty}, required: ${item.quantity}`,
        });
      }
    }

    // ── Atomic transaction ─────────────────────────────────────
    const updated = await this.prisma.$transaction(async (tx) => {
      // Acquire exclusive row lock — prevents two concurrent ship() calls on same transfer
      await tx.$executeRaw`SELECT id FROM transfers WHERE id::text = ${id} FOR UPDATE`;

      // Re-read post-lock for consistent state
      const transfer = await this.transfersRepository.findById(id, tx);
      if (!transfer) throw new NotFoundException('Transfer', id);

      // Re-validate status after lock (another request may have already shipped it)
      if (transfer.status !== TransferStatus.APPROVED) {
        throw new ValidationException({
          status: `Transfer is no longer APPROVED (concurrent update detected): ${transfer.status}`,
        });
      }

      // Process each item inside the transaction
      for (const item of transfer.items) {
        await this.shipItemInTx(item, transfer.sourceLocationId, transfer.transferNumber, id, userId, tx);
      }

      const updated = await this.transfersRepository.updateStatus(id, TransferStatus.IN_TRANSIT, tx);

      await tx.auditLog.create({
        data: {
          action: 'TRANSFER_SHIP',
          resource: 'transfer',
          resourceId: id,
          oldData: { status: TransferStatus.APPROVED },
          newData: { status: TransferStatus.IN_TRANSIT },
          userId: userId ?? null,
        },
      });

      return updated;
    }, { maxWait: 5000, timeout: 60000 }); // longer timeout for multi-item transfers

    // ── Events (outside tx) ────────────────────────────────────
    this.eventsService.publish(
      this.eventsService.createEvent('transfer.shipped', 'Transfer', id, {
        transferNumber: transferPre.transferNumber,
        itemCount: transferPre.items.length,
      }, { userId }),
    );

    this.logger.log(`Transfer shipped: ${transferPre.transferNumber} — now IN_TRANSIT`, 'TransfersService');
    return updated;
  }

  /**
   * Process one transfer item during ship: FIFO lot consumption + TRANSFER_OUT per lot
   * + source inventory decrement. All inside the caller's transaction.
   */
  private async shipItemInTx(
    item: { variantId: string; quantity: number; variant: { code: string } },
    sourceLocationId: string,
    transferNumber: string,
    transferId: string,
    userId: string | undefined,
    tx: Tx,
  ) {
    const lots = await this.lotsRepository.findFIFOLots(item.variantId, tx);

    let remaining = item.quantity;
    for (const lot of lots) {
      if (remaining <= 0) break;
      const consume = Math.min(lot.remainingQuantity, remaining);

      // Decrement inside tx — DB CHECK (remaining >= 0) catches any concurrent race
      await this.lotsRepository.decrementRemaining(lot.id, consume, tx);

      await this.inventoryRepository.createMovement(
        {
          variantId: item.variantId,
          locationId: sourceLocationId,
          lotId: lot.id,
          type: InventoryMovementType.TRANSFER_OUT,
          quantity: consume,
          referenceType: 'Transfer',
          referenceId: transferId,
          notes: `Transfer ${transferNumber} — shipped`,
          createdBy: userId,
        },
        tx,
      );

      remaining -= consume;
    }

    // Reduce source inventory snapshot inside tx
    await this.inventoryRepository.upsertQuantity(item.variantId, sourceLocationId, -item.quantity, tx);
  }

  // ─── RECEIVE ─────────────────────────────────────────────────

  /**
   * Receive a transfer at destination — fully atomic.
   *
   * Transaction scope:
   *   SELECT transfer FOR UPDATE          ← row lock prevents duplicate concurrent receives
   *   Re-validate status post-lock
   *   Per item: TRANSFER_IN movement      ← (tx)
   *   Per item: destination inventory++   ← (tx)
   *   markAllItemsReceived                ← (tx)
   *   updateStatus → RECEIVED             ← (tx)
   *   AuditLog                            ← (tx)
   */
  async receive(id: string, userId?: string) {
    // Pre-flight (no lock)
    const transferPre = await this.transfersRepository.findById(id);
    if (!transferPre) throw new NotFoundException('Transfer', id);

    if (transferPre.status !== TransferStatus.IN_TRANSIT) {
      throw new ValidationException({
        status: `Cannot receive a transfer in '${transferPre.status}' status. Only IN_TRANSIT transfers can be received.`,
      });
    }

    // ── Atomic transaction ─────────────────────────────────────
    const updated = await this.prisma.$transaction(async (tx) => {
      // Acquire exclusive row lock
      await tx.$executeRaw`SELECT id FROM transfers WHERE id::text = ${id} FOR UPDATE`;

      // Re-read post-lock
      const transfer = await this.transfersRepository.findById(id, tx);
      if (!transfer) throw new NotFoundException('Transfer', id);

      if (transfer.status !== TransferStatus.IN_TRANSIT) {
        throw new ValidationException({
          status: `Transfer is no longer IN_TRANSIT (concurrent update detected): ${transfer.status}`,
        });
      }

      for (const item of transfer.items) {
        await this.inventoryRepository.createMovement(
          {
            variantId: item.variantId,
            locationId: transfer.destinationLocationId,
            type: InventoryMovementType.TRANSFER_IN,
            quantity: item.quantity,
            referenceType: 'Transfer',
            referenceId: id,
            notes: `Transfer ${transfer.transferNumber} — received at ${transfer.destinationLocation.code}`,
            createdBy: userId,
          },
          tx,
        );

        await this.inventoryRepository.upsertQuantity(
          item.variantId,
          transfer.destinationLocationId,
          item.quantity,
          tx,
        );
      }

      await this.transfersRepository.markAllItemsReceived(id, tx);

      const updated = await this.transfersRepository.updateStatus(id, TransferStatus.RECEIVED, tx);

      await tx.auditLog.create({
        data: {
          action: 'TRANSFER_RECEIVE',
          resource: 'transfer',
          resourceId: id,
          oldData: { status: TransferStatus.IN_TRANSIT },
          newData: { status: TransferStatus.RECEIVED },
          userId: userId ?? null,
        },
      });

      return updated;
    }, { maxWait: 5000, timeout: 60000 });

    // ── Events (outside tx) ────────────────────────────────────
    this.eventsService.publish(
      this.eventsService.createEvent('transfer.received', 'Transfer', id, {
        transferNumber: transferPre.transferNumber,
        destinationLocationId: transferPre.destinationLocationId,
      }, { userId }),
    );

    this.logger.log(
      `Transfer received: ${transferPre.transferNumber} — RECEIVED at ${transferPre.destinationLocation.code}`,
      'TransfersService',
    );
    return updated;
  }

  // ─── CANCEL ──────────────────────────────────────────────────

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

    await this.prisma.auditLog.create({
      data: {
        action: 'TRANSFER_CANCEL',
        resource: 'transfer',
        resourceId: id,
        oldData: { status: transfer.status },
        newData: { status: TransferStatus.CANCELLED },
        userId: userId ?? null,
      },
    });

    this.eventsService.publish(
      this.eventsService.createEvent('transfer.cancelled', 'Transfer', id, {
        transferNumber: transfer.transferNumber,
      }, { userId }),
    );

    this.logger.log(`Transfer cancelled: ${transfer.transferNumber}`, 'TransfersService');
    return updated;
  }
}
