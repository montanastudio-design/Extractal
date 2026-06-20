---
name: FOR UPDATE row locks in Prisma $executeRaw — UUID type cast
description: Use id::text = ${param} not ${param}::uuid in $executeRaw FOR UPDATE when Prisma stores UUIDs as text columns.
---

## The Rule

In `prisma.$executeRaw` template literals, parameterized values are sent as PostgreSQL `text` type. If the column is stored as `text` (even for UUID fields defined with `@db.Uuid` in Prisma schema), this causes `operator does not exist: text = uuid` if you cast the **parameter** to uuid.

**Wrong:**
```typescript
await tx.$executeRaw`SELECT id FROM transfers WHERE id = ${id}::uuid FOR UPDATE`;
// Error: operator does not exist: text = uuid
```

**Correct:**
```typescript
await tx.$executeRaw`SELECT id FROM transfers WHERE id::text = ${id} FOR UPDATE`;
// Works: casts the column to text for comparison with the text parameter
```

## Why

Prisma 5 sends template literal interpolations as `text` parameters. Casting the parameter to `uuid` creates a `text = uuid` type mismatch. Casting the column to `text` aligns both sides.

## How to Apply

Applies everywhere `$executeRaw` is used with UUID columns in FOR UPDATE, WHERE clauses, or any raw SQL with UUID comparison. Check all `$executeRaw` and `$queryRaw` calls when writing new raw SQL involving ID columns.
