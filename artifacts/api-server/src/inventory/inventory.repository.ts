import { Injectable } from '@nestjs/common';
import { InventoryMovementType, Prisma } from '@prisma/client';
import { PrismaService } from '../database/prisma.service';
import { QueryInventoryDto } from './dto/query-inventory.dto';
import { QueryMovementDto } from './dto/query-movement.dto';

@Injectable()
export class InventoryRepository {
  constructor(private readonly prisma: PrismaService) {}

  // ─── INVENTORY SNAPSHOTS ────────────────────────────────────

  async findAll(query: QueryInventoryDto) {
    const { variantId, locationId, inStock, page = 1, limit = 20 } = query;
    const skip = (page - 1) * limit;

    const where: Prisma.InventoryWhereInput = {
      ...(variantId ? { variantId } : {}),
      ...(locationId ? { locationId } : {}),
      ...(inStock ? { quantity: { gt: 0 } } : {}),
    };

    const [data, total] = await Promise.all([
      this.prisma.inventory.findMany({
        where,
        skip,
        take: limit,
        orderBy: { updatedAt: 'desc' },
        include: {
          variant: {
            select: {
              id: true, code: true, name: true,
              product: { select: { id: true, code: true, name: true } },
            },
          },
          location: {
            select: {
              id: true, code: true, name: true,
              unit: { select: { id: true, code: true, name: true, type: true } },
            },
          },
        },
      }),
      this.prisma.inventory.count({ where }),
    ]);

    return { data, total, page, limit };
  }

  async findByVariantAndLocation(variantId: string, locationId: string) {
    return this.prisma.inventory.findUnique({
      where: { variantId_locationId: { variantId, locationId } },
    });
  }

  // Upsert inventory snapshot: create or increment/decrement
  async upsertQuantity(variantId: string, locationId: string, delta: number) {
    const existing = await this.findByVariantAndLocation(variantId, locationId);
    if (existing) {
      return this.prisma.inventory.update({
        where: { variantId_locationId: { variantId, locationId } },
        data: { quantity: { increment: delta } },
      });
    }
    return this.prisma.inventory.create({
      data: { variantId, locationId, quantity: Math.max(0, delta) },
    });
  }

  async getQuantity(variantId: string, locationId: string): Promise<number> {
    const inv = await this.findByVariantAndLocation(variantId, locationId);
    return inv?.quantity ?? 0;
  }

  // ─── INVENTORY MOVEMENTS ─────────────────────────────────────

  async findMovements(query: QueryMovementDto) {
    const { variantId, locationId, lotId, type, page = 1, limit = 50 } = query;
    const skip = (page - 1) * limit;

    const where: Prisma.InventoryMovementWhereInput = {
      ...(variantId ? { variantId } : {}),
      ...(locationId ? { locationId } : {}),
      ...(lotId ? { lotId } : {}),
      ...(type ? { type } : {}),
    };

    const [data, total] = await Promise.all([
      this.prisma.inventoryMovement.findMany({
        where,
        skip,
        take: limit,
        orderBy: { createdAt: 'desc' },
        include: {
          variant: { select: { id: true, code: true, name: true } },
          location: { select: { id: true, code: true, name: true } },
          lot: { select: { id: true, lotCode: true, unitCost: true } },
        },
      }),
      this.prisma.inventoryMovement.count({ where }),
    ]);

    return { data, total, page, limit };
  }

  async createMovement(data: {
    variantId: string;
    locationId?: string;
    lotId?: string;
    type: InventoryMovementType;
    quantity: number;
    referenceType?: string;
    referenceId?: string;
    notes?: string;
    createdBy?: string;
  }) {
    return this.prisma.inventoryMovement.create({ data });
  }
}
