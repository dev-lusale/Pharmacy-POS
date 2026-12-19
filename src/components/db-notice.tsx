import { isDatabaseConfigured } from "@/lib/db";

/** Shown instead of a page when the database has not been connected yet. */
export function DatabaseNotice() {
  if (isDatabaseConfigured()) return null;
  return (
    <div className="mx-auto mt-16 max-w-lg rounded-2xl bg-white p-6 shadow-sm ring-1 ring-black/5">
      <h1 className="text-lg font-semibold text-ink">Database not connected</h1>
      <p className="mt-2 text-sm text-muted">
        Pharmly needs a PostgreSQL database. Add the <code>DATABASE_URL</code> environment variable, then run
        <code> npm run db:migrate</code> once to create the tables.
      </p>
    </div>
  );
}
