---
name: Prisma nullable FK onDelete default
description: Nullable optional relations in Prisma default to SetNull, not Restrict — must be explicit for ERP history protection.
---

In Prisma, the default `onDelete` behavior differs by relation cardinality:

- **Required (non-nullable) FK** → default `onDelete: Restrict`
- **Optional (nullable) FK** → default `onDelete: SetNull`

This means a relation like:

```prisma
lot Lot? @relation(fields: [lotId], references: [id])
```

will **silently set `lotId = NULL`** on child rows when the parent Lot is deleted — it does NOT reject the delete.

**Why this matters for ERP:** InventoryMovement.lotId and InventoryMovement.locationId are nullable. Without explicit `onDelete: Restrict`, deleting a Lot or Location physically would orphan all movement references to it — destroying FIFO cost traceability and location audit history.

**How to apply:** Always add `onDelete: Restrict` explicitly on any nullable FK that points to an ERP ledger entity (Lot, Location, ProductVariant, etc.). Do not rely on Prisma's default for history-bearing relations.

```prisma
// Correct — self-defending schema
lot      Lot?      @relation(fields: [lotId], references: [id], onDelete: Restrict)
location Location? @relation(fields: [locationId], references: [id], onDelete: Restrict)
```
