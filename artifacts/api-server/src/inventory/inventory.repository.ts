import { Injectable } from '@nestjs/common';
import { InventoryMovementType, Prisma } from '@prisma/client';
import { PrismaService } from '../database/prisma.service';
import { QueryInventoryDto } from './dto/query-inventory.dto';
import { QueryMovementDto } from './dto/query-movement.dto';

type Tx = Prisma.TransactionClient;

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

  async findByVariantAndLocation(variantId: string, locationId: string, tx?: Tx) {
    const db = tx ?? this.prisma;
    return db.inventory.findUnique({
      where: { variantId_locationId: { variantId, locationId } },
    });
  }

  /**
   * Atomically upsert the inventory snapshot for (variantId, locationId) by delta.
   *
   * Two-path implementation to avoid a PostgreSQL CHECK constraint quirk:
   *
   * PostgreSQL evaluates CHECK constraints against the INSERT VALUES *before* ON CONFLICT
   * resolution. So `INSERT ... (quantity = -3) ON CONFLICT DO UPDATE SET quantity = existing + (-3)`
   * would raise `chk_inventory_quantity_non_negative` on the INSERT values even when the actual
   * DO UPDATE result (e.g. 108 - 3 = 105) is perfectly valid.
   *
   * Fix:
   *   - Positive delta  → INSERT ... ON CONFLICT DO UPDATE  (INSERT values are always valid: delta > 0)
   *   - Negative delta  → pure UPDATE only (no INSERT, no constraint on hypothetical INSERT values)
   *
   * The DB CHECK constraint (quantity >= 0) remains the final guard against underflow on the UPDATE path.
   * Callers are expected to validate stock sufficiency before calling this method with a negative delta.
   */
  async upsertQuantity(variantId: string, locationId: string, delta: number, tx?: Tx) {
    if (delta === 0) return;
    const db = tx ?? this.prisma;

    if (delta > 0) {
      // INSERT or increment: the INSERT values are valid (quantity = delta > 0)
      await db.$executeRaw`
        INSERT INTO inventory (id, "variantId", "locationId", quantity, "createdAt", "updatedAt")
        VALUES (gen_random_uuid(), ${variantId}, ${locationId}, ${delta}, NOW(), NOW())
        ON CONFLICT ("variantId", "locationId")
        DO UPDATE SET
          quantity = inventory.quantity + ${delta},
          "updatedAt" = NOW()
      `;
    } else {
      // Decrement only — never create a new row with negative quantity.
      // The pre-flight check in the calling service validates stock sufficiency first.
      // The DB CHECK constraint (quantity >= 0) is the last line of defence.
      const rowsAffected = await db.$executeRaw`
        UPDATE inventory
        SET quantity = quantity + ${delta}, "updatedAt" = NOW()
        WHERE "variantId" = ${variantId} AND "locationId" = ${locationId}
      `;
      if (rowsAffected === 0) {
        throw new Error(
          `No inventory snapshot for variant ${variantId} at location ${locationId}. ` +
          `Cannot apply negative delta ${delta}.`,
        );
      }
    }
  }

  async getQuantity(variantId: string, locationId: string, tx?: Tx): Promise<number> {
    const db = tx ?? this.prisma;
    const inv = await db.inventory.findUnique({
      where: { variantId_locationId: { variantId, locationId } },
      select: { quantity: true },
    });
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

  async createMovement(
    data: {
      variantId: string;
      locationId?: string;
      lotId?: string;
      type: InventoryMovementType;
      quantity: number;
      referenceType?: string;
      referenceId?: string;
      notes?: string;
      createdBy?: string;
    },
    tx?: Tx,
  ) {
    const db = tx ?? this.prisma;
    return db.inventoryMovement.create({ data });
  }
}
