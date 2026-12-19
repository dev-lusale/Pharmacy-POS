import { Pool, type PoolClient, type QueryResultRow } from "pg";

declare global {
  // Reuse one pool across hot reloads in development and across warm serverless invocations.
  // eslint-disable-next-line no-var
  var __pharmlyPool: Pool | undefined;
}

export function isDatabaseConfigured(): boolean {
  return Boolean(process.env.DATABASE_URL);
}

function createPool(): Pool {
  const url = process.env.DATABASE_URL;
  if (!url) {
    throw new Error("DATABASE_URL is not set. Add it in your environment settings.");
  }
  // Hosted Postgres (Neon, Supabase, etc.) requires TLS. Local databases do not.
  const isLocal = /localhost|127\.0\.0\.1/.test(url);
  return new Pool({
    connectionString: url,
    ssl: isLocal ? false : { rejectUnauthorized: false },
    max: 5,
    idleTimeoutMillis: 10_000,
  });
}

export function getPool(): Pool {
  if (!globalThis.__pharmlyPool) {
    globalThis.__pharmlyPool = createPool();
  }
  return globalThis.__pharmlyPool;
}

export async function query<T extends QueryResultRow = QueryResultRow>(
  text: string,
  params: unknown[] = [],
): Promise<T[]> {
  const result = await getPool().query<T>(text, params);
  return result.rows;
}

export async function queryOne<T extends QueryResultRow = QueryResultRow>(
  text: string,
  params: unknown[] = [],
): Promise<T | null> {
  const rows = await query<T>(text, params);
  return rows[0] ?? null;
}

/**
 * Runs `fn` inside a single database transaction. If `fn` throws, every change is rolled back.
 * Sales and stock adjustments must use this so stock and sales never disagree.
 */
export async function withTransaction<T>(fn: (client: PoolClient) => Promise<T>): Promise<T> {
  const client = await getPool().connect();
  try {
    await client.query("BEGIN");
    const result = await fn(client);
    await client.query("COMMIT");
    return result;
  } catch (error) {
    await client.query("ROLLBACK");
    throw error;
  } finally {
    client.release();
  }
}
