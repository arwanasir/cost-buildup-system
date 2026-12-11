# Multi-tenancy design note

Status: proposal for review. Nothing in this note is built yet.

## 1. In plain words

Today one deployment serves one company: one database, one set of suppliers, purchase orders, letters of credit and costs, and one admin. To sell the product as SaaS, one deployment must serve many customer companies ("tenants"), and each must see only its own data, as if it had its own installation.

The core idea: every business record carries the id of the tenant that owns it, and the database itself refuses to show a tenant anyone else's rows. The database enforcing the rule, and not just the application code, is what makes it safe to sell.

## 2. What exists today (verified in the code)

- 40 tables, around 250 database call sites in 51 services. A change that edits every call site would be large and easy to get wrong, so the design below avoids that.
- Every business table is global today. Examples: `users.email`, `suppliers.supplier_code`, `import_purchase_orders.po_number`, `letters_of_credit.lc_number`, `goods_receipts.grn_number`, `items.item_code` and `policy_settings.key` are unique across the whole database. Two customers could not both have supplier `SUP-001` or PO `PO-2026-0001`.
- Document numbers come from four global database sequences (`po_number_seq`, `shp_number_seq`, `lc_number_seq`, `grn_number_seq`).
- The ERP connection is one global setting (`ERP_BASE_URL`, `ERP_API_KEY` environment variables), and the inbound ERP calls use one global API key.
- Background jobs (LC expiry alerts, ERP sync dispatcher, variance checks) read all rows with no notion of an owner.
- Uploaded files go to one storage bucket under keys with no owner prefix.
- Reference data: the NBE exchange rates, the tariff table, the cost categories, the roles and permissions catalog and the policy settings are global rows.

## 3. Decisions

### D1. One shared database, one `tenant_id` column per business table (recommended)
The alternatives are a separate database per customer (strongest isolation, but costs and operations grow with every customer, and it does not fit free or low-cost hosting) or a separate schema per customer (awkward with migrations at scale). A shared database with a `tenant_id` column is the standard choice for this size of product.

### D2. The database enforces isolation, using Postgres row-level security (RLS)
Each request opens a database transaction and sets the tenant for that transaction (`set_config('app.tenant_id', …, true)`). RLS policies on every tenant table say: a row is visible and writable only if `tenant_id = current_setting('app.tenant_id')`.

How the existing code keeps working with few edits:
- The database handle that services already inject becomes a thin wrapper that uses the current request's transaction (kept in Node's `AsyncLocalStorage`). The roughly 250 query sites do not need to be edited one by one.
- `tenant_id` has a column default taken from the session setting, so inserts fill it in automatically.
- Forgetting a filter can no longer leak data, because RLS applies it anyway.

Requirement to verify early: RLS does not apply to database roles that bypass it, which includes Supabase's default `postgres` user. The app must connect with a dedicated low-privilege role, and migrations with a separate owner role. This needs one working experiment on the real host before we commit to the design.

### D3. Tenant data model
- New `tenants` table: id, name, slug, status (`active`, `suspended`), created_at, and branding fields (display name, logo, colours).
- `tenant_id uuid not null` on every business table, with an index. This covers users, suppliers, items, purchase orders and their lines, LCs and their documents, shipments, customs, cost entries, allocations, landed cost results, goods receipts, variances, notifications, audit ledger, ERP log and journal entries.
- Uniqueness becomes per tenant: `unique(tenant_id, po_number)` and so on, including `supplier_code`, `item_code`, `lc_number`, `grn_number` and `policy_settings.key`.
- **Users:** one user belongs to exactly one tenant; email stays unique across the platform so sign-in needs no tenant selector (open decision O1).
- **Numbering:** the four global sequences are replaced by a small per-tenant counter table, incremented atomically.

### D4. Shared reference data
- Global, read-only for tenants, editable only by the platform operator: the NBE exchange rates (public national data), the tariff table, and the roles/permissions catalog.
- Per tenant, copied from defaults when a tenant is created and editable by that tenant: cost categories and policy settings.
- Roles stay the built-in set in the first release; per-tenant custom roles are later (open decision O2).

### D5. Identity and access
- The access token carries `tenantId`. Every request's database transaction is opened with it.
- A **platform operator** role (the company's own staff) exists outside any tenant. It can create, suspend and inspect tenants, and it uses a separate guarded set of endpoints and a separate database role. Tenant admins never see other tenants.
- A suspended tenant's users cannot sign in, and their existing tokens stop working on the next request.

### D6. Files
Object keys get a mandatory prefix `tenants/<tenant_id>/…`, added in one place inside the storage service. Download links are only issued for keys whose prefix matches the caller's tenant.

### D7. Background jobs
Every scheduled job loops over active tenants and runs each tenant's work inside that tenant's context. Nothing runs "across everything".

### D8. ERP integration per tenant
The ERP URL and key move out of environment variables into a per-tenant integration record (the key stored encrypted). "ERP enabled" becomes a per-tenant fact, so one customer can run standalone while another connects its ERP. The inbound ERP API key identifies the tenant it belongs to.

### D9. Onboarding
A platform-operator action (and later a self-service sign-up page) creates a tenant, copies the default settings and categories, and creates its first admin with a one-time password, replacing today's single-admin seed step.

## 4. Build plan (each step ships on its own, with tests)

1. **Foundations.** `tenants` table, the experiment from D2 on the real host (non-bypass role, RLS working through the pooled connection), request-scoped transaction wrapper. Existing data becomes tenant #1 in the same migration.
2. **Schema.** `tenant_id` and RLS policies on all tables, per-tenant uniques, per-tenant numbering.
3. **Auth.** Tenant in the token, tenant status checks, platform operator role and endpoints.
4. **Files, jobs, ERP settings.** D6, D7 and D8.
5. **Onboarding and branding.** Create-tenant flow, per-tenant name and logo, which also gives us the product branding work.
6. **Proof.** An automated test that creates two tenants and checks, for every list and detail endpoint, that tenant B can never read or change tenant A's data, including direct id guessing. This suite is the evidence we show the company.

Rough size: it is a multi-week piece of work for one developer, and step 1 decides whether D2 works as designed. If the experiment fails, the fallback is application-level filtering of every query, which is slower to build and easier to get wrong.

## 5. Out of scope for the first release
Billing and subscription plans, usage limits, custom roles per tenant, single sign-on, per-tenant custom domains, and per-tenant database backups and restore. The design leaves room for all of them.

## 6. Risks
- **A bypass-capable database role would silently turn RLS off.** Mitigated by the early experiment and by a startup check that fails if the app role can bypass RLS.
- **Free-tier limits.** Many tenants on one free database is fine for demos and pilots; real customers need a paid database with backups.
- **Existing data migration.** Done once, inside a transaction, with a backup first.
- **Reports and landed-cost queries that use raw SQL** (three files today) need a manual check, because they are the places most likely to bypass the wrapper.

## 7. Decisions needed from the company
- O1. Sign-in: single global login by email (recommended), or a tenant address like `customer.app.com`.
- O2. Custom roles per tenant in the first release, or the built-in roles only.
- O3. Which tenant settings may customers change themselves, and which stay platform-controlled.
- O4. Sign-up: operator creates tenants (first release) or self-service sign-up.
- O5. Data residency and retention requirements, if any customer will ask for them.
