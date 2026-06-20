import { Injectable } from '@nestjs/common';
import { InventoryMovementType, Prisma } from '@prisma/client';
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
} from '../common/exceptions/business.exception';

type Tx = Prisma.TransactionClient;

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
   * Receive inventory atomically: Lot + InventoryMovement(RECEIPT) + Inventory snapshot + AuditLog.
   *
   * When called standalone (from the HTTP controller) it opens its own Prisma transaction.
   * When composed by PurchasesService.receive(), the caller passes an active tx so all writes
   * join the same atomic unit — if any step of the purchase receive fails, the lot rolls back too.
   *
   * Pre-flight validations (variant, location, lot code uniqueness) run BEFORE the transaction
   * opens so we fail fast without acquiring locks on valid-but-wrong input.
   */
  async receive(dto: ReceiveLotDto, userId?: string, externalTx?: Tx) {
    // ── Pre-flight (outside tx — fast fail, no locks held) ───────
    const variant = await this.prisma.productVariant.findUnique({ where: { id: dto.variantId } });
    if (!variant) throw new NotFoundException('ProductVariant', dto.variantId);

    const location = await this.prisma.location.findUnique({ where: { id: dto.locationId } });
    if (!location) throw new NotFoundException('Location', dto.locationId);

    const existingLot = await this.lotsRepository.findByCode(dto.lotCode);
    if (existingLot) {
      throw new ConflictException(`Lot with code '${dto.lotCode.toUpperCase()}' already exists`);
    }

    // ── Atomic write scope ────────────────────────────────────────
    const execute = async (tx: Tx) => {
      const lot = await this.lotsRepository.create(
        {
          variantId: dto.variantId,
          lotCode: dto.lotCode,
          supplierReference: dto.supplierReference,
          receivedAt: new Date(dto.receivedAt),
          unitCost: dto.unitCost,
          initialQuantity: dto.quantity,
          notes: dto.notes,
        },
        tx,
      );

      await this.inventoryRepository.createMovement(
        {
          variantId: dto.variantId,
          locationId: dto.locationId,
          lotId: lot.id,
          type: InventoryMovementType.RECEIPT,
          quantity: dto.quantity,
          notes: dto.notes,
          createdBy: userId,
        },
        tx,
      );

      await this.inventoryRepository.upsertQuantity(dto.variantId, dto.locationId, dto.quantity, tx);

      await tx.auditLog.create({
        data: {
          action: 'RECEIVE',
          resource: 'lot',
          resourceId: lot.id,
          newData: { lotCode: lot.lotCode, variantId: lot.variantId, quantity: dto.quantity, locationId: dto.locationId },
          userId: userId ?? null,
        },
      });

      return lot;
    };

    const lot = externalTx
      ? await execute(externalTx)
      : await this.prisma.$transaction(execute, { timeout: 15000 });

    // ── Domain events (outside tx — side effects, non-critical) ──
    this.eventsService.publish(
      this.eventsService.createEvent('lot.created', 'Lot', lot.id, {
        lotCode: lot.lotCode,
        variantId: lot.variantId,
        locationId: dto.locationId,
        quantity: dto.quantity,
        unitCost: dto.unitCost,
      }, { userId }),
    );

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
