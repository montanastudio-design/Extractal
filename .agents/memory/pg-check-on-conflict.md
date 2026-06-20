---
name: PostgreSQL CHECK constraint + ON CONFLICT quirk
description: PG evaluates CHECK constraints against INSERT VALUES before ON CONFLICT resolution; negative-delta upserts must use pure UPDATE.
---

## The Rule

When doing `INSERT ... ON CONFLICT DO UPDATE SET col = col + delta`, PostgreSQL evaluates CHECK constraints against the **INSERT VALUES** first — before resolving the conflict. If the INSERT value violates a constraint (e.g. `quantity = -3` against `CHECK (quantity >= 0)`), the error fires even if the DO UPDATE result would be valid (e.g. `108 + (-3) = 105`).

## Why

PostgreSQL's conflict resolution is a two-phase process: validate INSERT, then resolve conflict. Constraint checks happen in the first phase on the proposed INSERT row, not the post-update row.

## How to Apply

In `InventoryRepository.upsertQuantity`:

- **Positive delta** → use `INSERT ... ON CONFLICT DO UPDATE` (INSERT value = delta > 0, always valid)
- **Negative delta** → use pure `UPDATE inventory SET quantity = quantity + delta WHERE ...`; if 0 rows affected, throw — the row doesn't exist and stock can never be negative

The DB CHECK constraint (`quantity >= 0`) on the UPDATE path is still the final guard against underflow (concurrent decrements).

This same issue would affect any table with a CHECK constraint where the `ON CONFLICT DO UPDATE` path computes valid values but the INSERT fallback values are negative/invalid.
