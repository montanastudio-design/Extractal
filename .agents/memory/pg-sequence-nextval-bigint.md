---
name: PG sequence nextval BigInt
description: Prisma $queryRaw returns BigInt for PostgreSQL nextval(); must convert before formatting.
---

PostgreSQL's `nextval()` function returns type `bigint`. When called via Prisma's `$queryRaw`,
the pg driver delivers this as a JavaScript `BigInt` primitive, not a `number`.

**Rule:** Always convert with `Number()` before arithmetic or `String().padStart()`:

```typescript
const rows = await this.prisma.$queryRaw<[{ nextval: bigint }]>`
  SELECT nextval('purchase_number_seq')
`;
const seq = Number(rows[0].nextval);   // ← required
return `PO-${year}-${String(seq).padStart(5, '0')}`;
```

**Why:** Omitting the `Number()` conversion causes `String(BigInt)` to append `n`
(e.g. `"3n"`), silently corrupting the formatted document number.

**How to apply:** Any time a PG aggregate or sequence function returns BIGINT
(COUNT, nextval, sum of bigint columns) and you use it in string formatting or
arithmetic, wrap the result in `Number()`.
