import type { Metadata } from "next";
import Link from "next/link";
import { requireSection } from "@/lib/guard";
import { getOverview } from "@/lib/reports";
import { formatDateTime, formatMoney } from "@/lib/format";
import { Badge, Card, Empty, PageHeader, Stat } from "@/components/ui";

export const metadata: Metadata = { title: "Overview" };

export default async function OverviewPage({ searchParams }: { searchParams: Promise<{ denied?: string }> }) {
  const session = await requireSection("overview");
  const { denied } = await searchParams;
  const data = await getOverview(session.pharmacyId);
  const c = session.currency;

  const monthlyMax = Math.max(1, ...data.monthly.map((m) => Number(m.revenue)));
  const expiryTotal =
    data.expiry.expired + data.expiry.within_30 + data.expiry.within_60 + data.expiry.within_90;

  return (
    <div>
      <PageHeader
        title="Overview"
        description={`Live figures for ${session.pharmacyName}. Everything here is read from your sales and stock records.`}
        action={
          <Link
            href="/pos"
            className="inline-flex items-center justify-center rounded-xl bg-lime-400 px-4 py-2.5 text-sm font-semibold text-teal-900 shadow-sm hover:bg-lime-500"
          >
            Open Point of Sale
          </Link>
        }
      />

      {denied && (
        <p role="alert" className="mb-6 rounded-xl bg-amber-50 px-4 py-3 text-sm text-amber-800">
          Your role does not have access to that section.
        </p>
      )}

      <div className="grid grid-cols-2 gap-4 xl:grid-cols-4">
        <Stat tone="dark" label="Total sales" value={formatMoney(data.totals.total_sales, c)} hint="Completed sales, all time" />
        <Stat label="Total profit" value={formatMoney(data.totals.total_profit, c)} hint="Sale price minus batch purchase cost" />
        <Stat label="Today's revenue" value={formatMoney(data.today.revenue, c)} hint={`${data.today.count} sale(s) today`} />
        <Stat label="Monthly revenue" value={formatMoney(data.month.revenue, c)} hint={`${data.month.count} sale(s) this month`} />
        <Stat label="Total orders" value={String(data.totals.total_orders)} />
        <Stat label="Total customers" value={String(data.totals.total_customers)} />
        <Stat label="Products" value={String(data.stock.total_products)} hint={`${data.stock.out_of_stock} out of stock`} />
        <Stat label="Low-stock products" value={String(data.stock.low_stock)} hint="At or below minimum stock level" />
      </div>

      <div className="mt-6 grid gap-6 xl:grid-cols-3">
        <Card title="Sales analytics · last 12 months" className="xl:col-span-2">
          {data.monthly.every((m) => Number(m.revenue) === 0) ? (
            <Empty>No completed sales yet. Revenue will appear here after your first sale.</Empty>
          ) : (
            <div className="flex h-64 items-end gap-2 sm:gap-3" role="img" aria-label="Monthly revenue bar chart">
              {data.monthly.map((m) => {
                const pct = (Number(m.revenue) / monthlyMax) * 100;
                return (
                  <div key={m.month} className="flex h-full flex-1 flex-col items-center justify-end gap-2">
                    <span className="text-[10px] text-muted sm:text-xs">{Number(m.revenue) > 0 ? formatMoney(m.revenue, c).replace(/\.00$/, "") : ""}</span>
                    <div
                      className={`w-full rounded-full ${Number(m.revenue) > 0 ? "bg-teal-800" : "bg-slate-200"}`}
                      style={{ height: `${Math.max(pct, 3)}%` }}
                      title={`${m.month}: ${formatMoney(m.revenue, c)}`}
                    />
                    <span className="text-[10px] text-muted sm:text-xs">{m.month}</span>
                  </div>
                );
              })}
            </div>
          )}
        </Card>

        <Card title="Expiry watch">
          <ul className="space-y-3 text-sm">
            <ExpiryRow label="Expired (still in stock)" value={data.expiry.expired} tone="bad" />
            <ExpiryRow label="Expiring within 30 days" value={data.expiry.within_30} tone="warn" />
            <ExpiryRow label="Expiring within 60 days" value={data.expiry.within_60} tone="warn" />
            <ExpiryRow label="Expiring within 90 days" value={data.expiry.within_90} tone="neutral" />
          </ul>
          {expiryTotal === 0 && <p className="mt-4 text-xs text-muted">No batches are close to expiry.</p>}
          <p className="mt-4 text-xs text-muted">Expired batches are never sold at checkout.</p>
        </Card>
      </div>

      <div className="mt-6 grid gap-6 xl:grid-cols-2">
        <Card title="Top-selling medicines">
          {data.topSellers.length === 0 ? (
            <Empty>No sales yet.</Empty>
          ) : (
            <ol className="divide-y divide-slate-100">
              {data.topSellers.map((p, i) => (
                <li key={p.product_name} className="flex items-center justify-between gap-3 py-3 text-sm">
                  <span className="flex min-w-0 items-center gap-3">
                    <span className="flex h-7 w-7 flex-shrink-0 items-center justify-center rounded-lg bg-lime-400 text-xs font-semibold text-teal-900">{i + 1}</span>
                    <span className="truncate font-medium text-ink">{p.product_name}</span>
                  </span>
                  <span className="whitespace-nowrap text-muted">
                    {p.units} units · {formatMoney(p.revenue, c)}
                  </span>
                </li>
              ))}
            </ol>
          )}
        </Card>

        <Card
          title="Recent transactions"
          action={<Link href="/sales" className="text-sm font-medium text-teal-800 hover:underline">View all</Link>}
        >
          {data.recent.length === 0 ? (
            <Empty>No transactions yet.</Empty>
          ) : (
            <ul className="divide-y divide-slate-100 text-sm">
              {data.recent.map((s) => (
                <li key={s.id} className="flex items-center justify-between gap-3 py-3">
                  <div className="min-w-0">
                    <p className="truncate font-medium text-ink">{s.reference}</p>
                    <p className="text-xs text-muted">
                      {formatDateTime(s.created_at)}
                      {s.cashier ? ` · ${s.cashier}` : ""}
                    </p>
                  </div>
                  <div className="flex items-center gap-3">
                    <Badge tone={s.status === "completed" ? "good" : "neutral"}>{s.status}</Badge>
                    <span className="whitespace-nowrap font-semibold">{formatMoney(s.total, c)}</span>
                  </div>
                </li>
              ))}
            </ul>
          )}
        </Card>
      </div>
    </div>
  );
}

function ExpiryRow({ label, value, tone }: { label: string; value: number; tone: "bad" | "warn" | "neutral" }) {
  return (
    <li className="flex items-center justify-between gap-3">
      <span className="text-ink">{label}</span>
      <Badge tone={value === 0 ? "neutral" : tone}>{value} batch{value === 1 ? "" : "es"}</Badge>
    </li>
  );
}
