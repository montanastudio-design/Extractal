-- Phase 6.5 — DB integrity constraints
-- Applied via: pnpm prisma:constraints
-- Safe to re-run: IF NOT EXISTS guards prevent duplicate constraint errors.

-- Prevent negative inventory snapshots
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conname = 'chk_inventory_quantity_non_negative'
  ) THEN
    ALTER TABLE inventory
      ADD CONSTRAINT chk_inventory_quantity_non_negative
      CHECK (quantity >= 0);
  END IF;
END;
$$;

-- Prevent negative lot remaining stock
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conname = 'chk_lot_remaining_non_negative'
  ) THEN
    ALTER TABLE lots
      ADD CONSTRAINT chk_lot_remaining_non_negative
      CHECK ("remainingQuantity" >= 0);
  END IF;
END;
$$;
