-- ============================================================
-- Gravity Zero — Phase 7.1 Manual Migrations
-- Applied once after `prisma db push` creates the base tables.
-- Safe to re-run: all statements use IF NOT EXISTS.
-- ============================================================

-- ─── Sequences ───────────────────────────────────────────────────────────────

-- sale_number_seq
-- Used by SalesService to generate concurrency-safe sale numbers.
-- Format: 'SALE-' || LPAD(nextval('sale_number_seq')::text, 6, '0')
-- Example output: SALE-000001
--
-- WHY a sequence instead of COUNT()+1:
--   COUNT()+1 reads the current row count and adds 1. Under concurrent
--   transactions two sessions can read the same count simultaneously and
--   generate the same number. Sequences are atomic at the PostgreSQL engine
--   level — nextval() always returns a unique, monotonically increasing value
--   regardless of concurrency. This matches the pattern already established
--   for purchase_number_seq and transfer_number_seq in Phases 5–6.
--
-- NOTE: nextval() returns a PostgreSQL bigint. In Prisma $queryRaw this
--   arrives as a JavaScript BigInt. Wrap with Number() before formatting:
--   const [row] = await prisma.$queryRaw`SELECT nextval('sale_number_seq')`;
--   const n = Number(row.nextval);
CREATE SEQUENCE IF NOT EXISTS sale_number_seq
  START 1
  INCREMENT 1
  NO MAXVALUE
  CACHE 1;

-- pos_session_number_seq
-- Used by PosSessionService to generate concurrency-safe session numbers.
-- Format: 'SESS-' || LPAD(nextval('pos_session_number_seq')::text, 6, '0')
-- Example output: SESS-000001
--
-- Same concurrency rationale as sale_number_seq above.
CREATE SEQUENCE IF NOT EXISTS pos_session_number_seq
  START 1
  INCREMENT 1
  NO MAXVALUE
  CACHE 1;

-- ─── Partial Unique Index: One OPEN session per CashRegister ─────────────────

-- WHY application-layer validation alone is insufficient:
--
-- 1. TOCTOU race condition (Time-Of-Check-Time-Of-Use):
--      Transaction A reads: no OPEN session for register X → proceeds
--      Transaction B reads: no OPEN session for register X → proceeds
--      Transaction A inserts OPEN session → commits
--      Transaction B inserts OPEN session → commits   ← two OPEN sessions
--    Both passed the application check before either committed. The window
--    is small but real in any concurrent multi-cashier environment.
--
-- 2. Direct database access:
--    Admin SQL tools, seed scripts, integration test helpers, data migrations,
--    and any client holding a database connection can INSERT rows that bypass
--    the NestJS service layer entirely. The constraint must live in the DB.
--
-- 3. Future service changes:
--    Any developer adding a new code path (bulk import, admin override, etc.)
--    must not be able to accidentally violate the invariant by forgetting the
--    application-level check. DB constraints enforce correctness regardless
--    of which service or script inserts the row.
--
-- HOW it works:
--    A standard unique index on (cash_register_id) would block having two
--    sessions for the same register at any status — including CLOSED, which
--    is wrong. A PARTIAL unique index with WHERE status = 'OPEN' only applies
--    the uniqueness constraint to rows in the OPEN state. Multiple CLOSED
--    sessions for the same register (one per shift) are allowed and expected.
-- NOTE: Prisma does not add @map directives to fields by default, so column
-- names match the Prisma field names (camelCase), not snake_case. The column
-- is "cashRegisterId", not "cash_register_id".
CREATE UNIQUE INDEX IF NOT EXISTS pos_sessions_one_open_per_register
  ON pos_sessions ("cashRegisterId")
  WHERE status = 'OPEN';
