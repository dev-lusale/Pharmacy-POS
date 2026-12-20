// Applies db/schema.sql to the database in DATABASE_URL.
// Usage: DATABASE_URL=... npm run db:migrate
// As part of the build: node scripts/migrate.mjs --build
//   - on Vercel (VERCEL=1) a missing DATABASE_URL fails the build, so a deploy never goes out without a schema
//   - locally without DATABASE_URL the build step is skipped
// The schema uses IF NOT EXISTS and ADD COLUMN IF NOT EXISTS, so re-running it is safe.
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";
import pg from "pg";

const url = process.env.DATABASE_URL;
const onBuild = process.argv.includes("--build");
if (!url) {
  if (onBuild && !process.env.VERCEL) {
    console.log("DATABASE_URL not set; skipping schema migration during local build.");
    process.exit(0);
  }
  console.error("DATABASE_URL is not set.");
  process.exit(1);
}

const here = dirname(fileURLToPath(import.meta.url));
const sql = readFileSync(join(here, "..", "db", "schema.sql"), "utf8");
const isLocal = /localhost|127\.0\.0\.1/.test(url);
const client = new pg.Client({
  connectionString: url,
  ssl: isLocal ? false : { rejectUnauthorized: false },
});

try {
  await client.connect();
  await client.query(sql);
  console.log("Schema applied successfully.");
} catch (error) {
  console.error("Migration failed:", error.message);
  process.exitCode = 1;
} finally {
  await client.end();
}
