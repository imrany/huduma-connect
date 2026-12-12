# Database Migrations

Huduma Hub runs versioned SQL migrations **automatically on server startup** (`initDatabase()` in `src/db/index.ts`, powered by `src/db/migrator.ts`). Both **SQLite** and **PostgreSQL** are supported from the same `/migrations` directory.

---

## How It Works

1. **Startup execution**:
   Whenever the server starts (`npm run dev`, `npm start`, or Docker), `initDatabase()` invokes `runDatabaseMigrations()` before running at-rest encryption setup or accepting HTTP/WebSocket traffic.
2. **Migration tracking (`schema_migrations`)**:
   The runner ensures a `schema_migrations` table exists in the target database:
   | Column | Purpose |
   | --- | --- |
   | `version` | Numeric prefix from the filename (e.g. `0001`, `0002`), primary key |
   | `name` | Descriptive suffix from the filename (e.g. `initial_schema`) |
   | `filename` | Full `.sql` filename |
   | `checksum` | SHA-256 hash of normalized file contents (`\n` line endings) |
   | `applied_at` | ISO-8601 UTC timestamp when applied |
   | `execution_ms` | Duration in milliseconds |
3. **Ordered discovery**:
   All `NNNN_description.sql` files inside `/migrations` are read, validated (no duplicate version prefixes), and sorted numerically by version (`0001`, `0002`, `0003`, ...).
4. **Checksum verification**:
   Previously applied migrations are verified against their recorded SHA-256 checksum. If an already-applied migration file was altered, startup aborts with an explicit error so schema drift never goes unnoticed.
5. **Transactional execution & locking**:
   - **SQLite**: Each pending migration runs inside `BEGIN IMMEDIATE ... COMMIT` (rolled back completely on any SQL error). After migrations complete, `PRAGMA optimize` runs.
   - **PostgreSQL**: Each pending migration runs inside a pooled client transaction (`BEGIN ... COMMIT`) guarded by a transaction-scoped advisory lock (`pg_advisory_xact_lock`) so concurrent replicas cannot race on startup.

---

## File Naming & Dialect Directives

Migration filenames must match:

```text
<4+-digit-version>_<snake_case_name>.sql
```

Examples:
- `0001_initial_schema.sql`
- `0002_user_location_source.sql`
- `0003_add_ticket_tags.sql`

### Shared vs. Dialect-Specific SQL

By default, statements at the top of a `.sql` file target **both** drivers (`-- @all`). When SQLite and PostgreSQL syntax differs (such as `INTEGER PRIMARY KEY AUTOINCREMENT` vs. `SERIAL PRIMARY KEY`, or `INTEGER` booleans vs. `BOOLEAN`), use dialect markers on their own line:

```sql
-- @sqlite
CREATE TABLE example (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  is_active INTEGER NOT NULL DEFAULT 1
);

-- @postgres
CREATE TABLE example (
  id SERIAL PRIMARY KEY,
  is_active BOOLEAN NOT NULL DEFAULT TRUE
);

-- @all
CREATE INDEX IF NOT EXISTS example_active_idx ON example(is_active);
```

Supported markers:
- `-- @all` (or `-- @dialect all`) — runs on both SQLite and PostgreSQL
- `-- @sqlite` (or `-- @dialect sqlite`) — runs only on SQLite
- `-- @postgres` (or `-- @dialect postgres`) — runs only on PostgreSQL

### Safe Column Additions on SQLite

SQLite does not natively support `ALTER TABLE ... ADD COLUMN IF NOT EXISTS`. The migrator automatically recognizes `ALTER TABLE <table> ADD COLUMN IF NOT EXISTS <column> <definition>` on SQLite by checking `PRAGMA table_info(<table>)` first—adding the column only when missing and skipping it cleanly when already present.

---

## Adding a New Migration

1. Update the Drizzle schema definitions in `src/db/schema.sqlite.ts` and `src/db/schema.pg.ts`.
2. Create the next sequential file in `/migrations` (e.g. `0003_add_department_sla_hours.sql`).
3. Keep statements compatible with both SQLite and PostgreSQL (or split differing DDL with `-- @sqlite` / `-- @postgres`).
4. Never edit a migration file that has already been applied to existing environments; create a new numbered migration instead.
5. Restart the server or run the CLI manually to apply and verify.

---

## CLI Commands

You can also inspect status or run pending migrations manually without booting the HTTP server:

```bash
# Apply any pending migrations and print a summary
npm run migrate

# Inspect applied vs. pending migrations without modifying the database
npm run migrate:status
```
