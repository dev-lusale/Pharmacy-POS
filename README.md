# Pharmly

Pharmacy point-of-sale and management system for pharmacies in Zambia (ZMW, Africa/Lusaka).
See [ARCHITECTURE.md](./ARCHITECTURE.md) for design decisions and the roadmap.

## Run it locally

1. Install dependencies: `npm install`
2. Copy `.env.example` to `.env.local` and set `DATABASE_URL` to a PostgreSQL database.
3. Create the tables: `npm run db:migrate` (safe to run more than once)
4. Start the app: `npm run dev`, then open http://localhost:3000
5. Register your pharmacy at `/setup`.

## Tests

- Type check: `npm run typecheck`
- Production build: `npm run build`
- Browser tests: start the app, then run
  `DATABASE_URL=<test database> npm run test:e2e`.
  Point this at a **test** database only. The test creates pharmacies, products and sales.
  Set `CHROME_PATH` if Chrome is not on the default path, and `BASE_URL` if the app is not on port 3100.

## Deploying to Vercel

1. Create a PostgreSQL database (for example Neon or Supabase) and copy its connection string.
2. In the Vercel project, add the environment variable `DATABASE_URL`.
3. Run the migration once against that database: `DATABASE_URL=<production url> npm run db:migrate`.
4. Deploy. Vercel runs `npm run build`.

Never commit `.env*` files. Secrets belong in Vercel's environment settings.
