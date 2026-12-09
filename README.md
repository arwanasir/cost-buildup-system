# Cost Buildup for Imported Items

An ERP-style application for managing imported goods from supplier and item setup through purchase orders, approvals, shipments, customs, landed cost, goods receipts, optional ERP posting, reports, and audit history. The ERP connection is optional: without one the product runs standalone and keeps landed unit costs itself.

## Project Structure

- `apps/backend`: NestJS REST API, PostgreSQL persistence through Drizzle, authentication and permissions, business workflows, document storage, notifications, and ERP mock integration.
- `apps/frontend`: React, TypeScript, and Vite web application.
- `apps/docker`: Docker Compose configuration and the ERP mock service.
- `SRS_CostBuildup_ImportedItems.md`: canonical requirements reference. API inspection is available through Swagger at `/api/docs` when the backend is running.

Backend modules are organized by business domain under `apps/backend/src` (including auth/users, master data, purchase orders, letters of credit, shipments, customs, cost register/allocation/landed cost, goods receipts, ERP sync, reports, audit, notifications, storage, and database schema/migrations). Frontend code under `apps/frontend/src/features` follows the same domain areas; shared routing, layout, UI, API client, state, and tests live in `app`, `components`, `lib`, `store`, and `test`.

## Main Business Flow

1. Configure suppliers, items, tariffs, exchange rates, cost categories, users, roles, and settings.
2. Create and approve a purchase order.
3. Open a letter of credit when required and capture bank charges.
4. Create a shipment from outstanding purchase order lines; attach shipping documents and commercial invoices.
5. Prepare a customs declaration, calculate duty and VAT, record payment, and clear the shipment.
6. Enter and allocate shipment costs, calculate per-item landed cost, and complete finalisation checks.
7. Create a goods receipt after clearance, record discrepancies, and process claims/variances.
8. Post inventory and finance entries to the ERP mock; review reports, notifications, lineage, and audit history.

If a GRN is posted before landed-cost finalisation, inventory receives the
estimated unit cost first and the GRN is flagged for adjustment. After a Finance
Manager approves the adjustment journal, the final per-unit costs are sent to
the ERP inventory mock. Both ERP calls use stable identifiers so retries do not
create duplicate receipts, journal entries, or cost adjustments.

**LC bank-charge allocation choice:** a charge is divided equally among the
shipments linked to its LC when it is synchronized. If the charge is recorded
before any shipment exists, the first subsequently created shipment receives
the full charge. Existing allocations are not rebalanced when later shipments
are created. The landed-cost allocator then allocates each shipment's bank
charge to its items by item value.

## Requirements

- Node.js 20 or newer.
- npm (backend dependencies are locked in `apps/backend/package-lock.json`).
- pnpm 10 or newer for the frontend (`corepack enable` can enable Corepack-managed pnpm).
- Docker Desktop with Docker Compose.

## Run From Scratch (Windows PowerShell)

Run from the repository root unless a step changes directory. Create local environment files from the examples; do not commit the resulting `.env` files:

```powershell
Copy-Item apps\.env.example apps\.env
Copy-Item apps\frontend\.env.example apps\frontend\.env
```

Start PostgreSQL, MinIO, Mailpit, and the ERP mock:

```powershell
docker compose --env-file apps\.env -f apps\docker\docker-compose.yml up -d postgres minio mailpit erp-mock
```

In terminal 1, install the backend dependencies, migrate and seed the database, then start the API:

```powershell
cd apps\backend
npm ci
npm run db:migrate
npm run db:seed:demo
npm run start:dev
```

Apply the committed migrations with `npm run db:migrate`. Do not run
`npm run db:generate` (or `drizzle-kit generate`) blindly: the migration journal
contains migrations `0000` through `0015`, but Drizzle currently has only the
`0000` snapshot. Generating a migration from that incomplete snapshot history
can propose changes that are already present in later committed migrations.
Review and reconcile the migration snapshots before generating new migrations.
The `db:reset` command is destructive to its configured database; it now
reapplies committed migrations and does not generate a new migration.

The API base URL is `http://localhost:3000/api/v1`; health is at `http://localhost:3000/api/v1/health`, and Swagger is at `http://localhost:3000/api/docs`.

In terminal 2, install and start the frontend:

```powershell
cd apps\frontend
pnpm install --frozen-lockfile
pnpm run dev
```

Open `http://localhost:5173`. The frontend API URL is configured by `VITE_API_URL` in `apps/frontend/.env`.

### Demo Login

The demo seed provides `admin@company.com` with password `Password123!`. Other seeded demo accounts use the same password, including `importer@company.com`, `finance.officer@company.com`, `finance.mgr@company.com`, `inventory.mgr@company.com`, `customs@company.com`, `auditor@company.com`, and `executive@company.com`. These are local demo credentials only; change or remove them for any deployed environment.

### Optional Full Docker Run

After creating `apps\.env`, build and start the complete stack:

```powershell
docker compose --env-file apps\.env -f apps\docker\docker-compose.yml up --build
```

In another terminal, initialize the database inside the running backend container:

```powershell
docker exec cost_buildup_backend npm run db:migrate
docker exec cost_buildup_backend npm run db:seed:demo
```

The local ERP mock health check is at `http://localhost:3001/health`. Approved
inventory adjustments can be inspected at
`http://localhost:3001/inventory/adjustments/{journal-id}`. The mock stores
records in memory, so its data is cleared when the container restarts.

## Production Deployment

Local development uses `apps/docker/docker-compose.yml` (mock ERP, Mailpit, dev servers). Production uses a separate file with none of that.

1. Copy `apps/.env.production.example` to `apps/.env.production` and replace **every** value. The backend refuses to start in production if required settings are missing or the ERP key is still the `mock_erp_key` placeholder. JWT secrets must be at least 32 random characters.
2. Build and start (from `apps/docker`):

```powershell
docker compose -f docker-compose.prod.yml --env-file ..\.env.production up -d --build
```

3. Migrations are applied automatically each time the backend starts. Create the first administrator (one time). The generated password is printed once and must be changed at first login:

```powershell
docker compose -f docker-compose.prod.yml --env-file ..\.env.production exec -e SEED_ADMIN_EMAIL=admin@yourdomain.com backend node dist/src/db/seed/seed.js
```

   Production seeding creates reference data and that single admin only. Demo and performance seeds refuse to run when `NODE_ENV=production`.
4. Put a TLS reverse proxy (nginx, Caddy, a cloud load balancer) in front of the backend (`127.0.0.1:3000`) and frontend (`127.0.0.1:8080`). Set `FRONTEND_URL` and `VITE_API_URL` to the public HTTPS addresses.
5. **File downloads:** document downloads are presigned MinIO links built from `MINIO_PUBLIC_ENDPOINT`, and MinIO has no published port in the production file. Route that public address (for example `https://files.yourdomain.com`) through the reverse proxy to the `minio` service on port 9000, passing the `Host` header unchanged (the signature covers it). Upload, signed download and the bucket check were verified locally with the port published.
6. Swagger (`/api/docs`) is disabled in production unless `ENABLE_API_DOCS=true`.
7. Users created from the Users page receive a one-time temporary password and must change it at first login. The API rejects every other request until they do.

If PostgreSQL is a managed service instead of the bundled container, remove the `postgres`, `db-backup` and `wal-archive-init` services, set `DATABASE_URL`, and leave `DATABASE_SSL` unset so connections are encrypted.

## Backups and Recovery

The bundled `db-backup` service takes a dump and a base backup every 6 hours and Postgres archives WAL continuously for point-in-time recovery. See `apps/docker/backup/README.md` for the restore test and recovery steps. Copy the backup volumes off the host and mirror the MinIO bucket separately.

## Known Limits

- Single-tenant: one deployment serves one organisation (multi-tenancy is planned, not implemented).
- The ERP integration is optional. Without `ERP_BASE_URL` and `ERP_API_KEY` the product runs standalone (costs are calculated and kept here, nothing is posted). With both set it posts to an ERP using the SRS 7.1/7.2 contract; only a mock ERP exists today, so a real ERP needs an adapter for its own API.
- Point-in-time recovery steps are documented but not rehearsed on a staging copy.
- Free hosting tiers cannot satisfy the SRS backup and recovery requirements; use a host with persistent volumes or a managed database with automated backups.
- Load testing and an external security review have not been performed.

## Verify and Test

Backend, from `apps\backend`:

```powershell
npm run typecheck
npm run build
npm test -- --runInBand
```

Frontend, from `apps\frontend`:

```powershell
pnpm run typecheck
pnpm run build
pnpm test
```

### Backend End-to-End Tests

The backend e2e setup drops and recreates its target database before running,
then removes it during teardown. Use a PostgreSQL user with permission to create
and drop databases. Never use your development, submission, or production
database. From `apps\backend`, set the URL to a disposable database whose name
starts with `costbuildup_e2e_`, then run the suite:

```powershell
$env:E2E_DATABASE_URL = "postgresql://cost_buildup_user:password@localhost:5432/costbuildup_e2e_local"
$env:E2E_ALLOW_DATABASE_RESET = "true"
npm run test:e2e
```

Both environment variables are required. The database name prefix is checked
before reset. The suite migrates and seeds the database itself. ERP requests in
the GRN e2e test are intercepted using `ERP_BASE_URL` (default:
`http://localhost:3001`), matching the example environment configuration.
The audit-ledger integration test inserts a disposable audit row and verifies
that UPDATE, DELETE, and TRUNCATE are rejected by PostgreSQL.

### Browser End-to-End Tests

The Playwright setup seeds demo data but does not reset the database. Prepare a
disposable database first. From `apps\backend`, set the test database variables,
prepare the database, and start the API against that same URL:

```powershell
$env:E2E_DATABASE_URL = "postgresql://cost_buildup_user:password@localhost:5432/costbuildup_e2e_local"
$env:E2E_ALLOW_DATABASE_RESET = "true"
$env:DATABASE_URL = $env:E2E_DATABASE_URL
$env:SEED_DATABASE_URL = $env:E2E_DATABASE_URL
npx ts-node test/prepare-e2e-database.ts
npm run db:seed:demo
npm run start:dev
```

In another terminal, from `apps\frontend`, set the two `E2E_` variables to the
same values and run `pnpm run e2e`. The Playwright setup checks the explicit
reset confirmation and the `costbuildup_e2e_` database-name prefix, then seeds
demo records using `E2E_DATABASE_URL`. To start with a clean database on a later
run, stop the API and rerun `npx ts-node test/prepare-e2e-database.ts` from the
backend terminal. It recreates only the guarded e2e database.
