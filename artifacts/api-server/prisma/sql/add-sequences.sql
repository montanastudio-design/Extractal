-- Phase 6.6 — Document Number Sequences
-- Applied via: pnpm prisma:sequences
-- Idempotent: safe to re-run. Sequences are only advanced forward, never reset.

-- ── Purchase order sequence ──────────────────────────────────────────────────
CREATE SEQUENCE IF NOT EXISTS purchase_number_seq
  START 1
  INCREMENT 1
  MINVALUE 1
  NO CYCLE;

-- Advance sequence past existing purchase count so the next nextval never
-- collides with a pre-existing document number.  Only moves forward.
DO $$
DECLARE
  db_count  BIGINT;
  seq_last  BIGINT;
BEGIN
  SELECT COUNT(*)  INTO db_count FROM purchases;
  SELECT last_value INTO seq_last FROM purchase_number_seq;
  IF db_count > seq_last THEN
    PERFORM setval('purchase_number_seq', db_count);
  END IF;
END;
$$;

-- ── Transfer sequence ────────────────────────────────────────────────────────
CREATE SEQUENCE IF NOT EXISTS transfer_number_seq
  START 1
  INCREMENT 1
  MINVALUE 1
  NO CYCLE;

DO $$
DECLARE
  db_count  BIGINT;
  seq_last  BIGINT;
BEGIN
  SELECT COUNT(*)  INTO db_count FROM transfers;
  SELECT last_value INTO seq_last FROM transfer_number_seq;
  IF db_count > seq_last THEN
    PERFORM setval('transfer_number_seq', db_count);
  END IF;
END;
$$;
