# Pharmly architecture

Pharmly is a multi-tenant pharmacy point-of-sale and management system for pharmacies in Zambia.
This document describes what is built in Phase 1 and the decisions behind it.

## Stack

| Layer | Choice | Why |
|---|---|---|
| Web app | Next.js 16 (App Router), TypeScript | Server-rendered pages and server actions in one deploy target, first-class on Vercel |
| Styling | Tailwind CSS 4 | Fast, consistent design tokens (teal sidebar, lime accent) |
| Database | PostgreSQL via `pg` | Relational integrity, transactions for sales and stock, works with Neon, Supabase or any Postgres |
| Validation | Zod | Input checked on the server before any database write |
| Auth | Email + password (scrypt), opaque session tokens stored hashed | No third-party dependency, sessions can be revoked |
| Tests | Playwright (browser) against a real Postgres | Exercises the full path: UI → server action → transaction → database |

## Multi-tenancy

- Every business table has a `pharmacy_id` column.
- The pharmacy is never taken from the browser. It comes from the signed-in session (`getSession`), and every query filters on it.
- Tests check that a second pharmacy cannot see the first pharmacy's products.
- Platform administration (Phase 7) will use a separate role with no `pharmacy_id`.

## Roles and access

Roles: `owner`, `pharmacist`, `cashier`, `inventory_manager`. The permission map lives in `src/lib/permissions.ts`.
Every protected page calls `requireSection(...)` on the server, so hiding a sidebar link is never the only protection.
A user who opens a section outside their role is sent to the first section that role can use.

## Sales and stock (business rules)

Checkout (`src/app/actions/pos.ts`) runs in a single database transaction:

1. Prices are read from the database. The browser's prices are ignored.
2. Stock is allocated by **FEFO** (first expiry, first out). Only batches with quantity > 0 and expiry on or after today (Africa/Lusaka) are eligible.
3. The batch rows are locked (`FOR UPDATE`) so two cashiers cannot sell the same stock.
4. If there is not enough sellable stock, the whole sale is rolled back and the cashier sees the exact shortfall.
5. Each sale line stores the batch's purchase cost, so profit uses the real cost.
6. Stock movements, payments and an audit log entry are written in the same transaction.

Money is calculated in integer ngwee (1/100 kwacha) to avoid floating-point rounding errors.

Tax is configurable per pharmacy (`tax_enabled`, `tax_rate`). The default is off with a rate of 0. No rate is hardcoded.

## Data model

See `db/schema.sql`. Main tables: `pharmacies`, `users`, `sessions`, `products`, `batches`, `stock_movements`,
`customers`, `sales`, `sale_items`, `payments`, `audit_logs`.

Batch-level stock is held in `batches`; `products` holds the medicine definition and selling price.
Stock movements are an append-only history of every change, with a reference and the user who made it.

## Dashboard figures

All figures are SQL aggregates over the database (`src/lib/reports.ts`). "Today" and "this month" use the
pharmacy's local calendar. There are no placeholder or sample numbers.

## What is built and what is next

| Phase | Area | Status |
|---|---|---|
| 1 | Architecture, auth, schema, tenant isolation, roles | Built |
| 2 | Dashboard and responsive UI | Overview built; filters (daily/weekly/yearly) next |
| 3 | Medicine and inventory management | Add medicine and stock view built; adjustments, edit and movement history next |
| 4 | POS and checkout | Search, cart, split payments, atomic checkout, receipt built; PDF receipts, barcode camera scanning, returns/refunds next |
| 5 | Customers, suppliers, orders | Not built yet |
| 6 | Reports and analytics, exports | Not built yet |
| 7 | Multi-tenant admin, subscriptions, staff management | Not built yet |
| 8 | Hardening: rate limiting, email verification, monitoring, deployment checks | Not built yet |

Not included yet: refunds, PDF and Excel exports, mobile money integration (payments are recorded manually with an optional reference), SMS or email notifications.
