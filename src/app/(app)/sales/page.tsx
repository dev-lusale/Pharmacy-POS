import type { Metadata } from "next";
import { requireSection } from "@/lib/guard";
import { listSales } from "@/lib/reports";
import { formatDateTime, formatMoney } from "@/lib/format";
import { Badge, Card, Empty, PageHeader } from "@/components/ui";

export const metadata: Metadata = { title: "Sales & Orders" };

const METHOD_LABELS: Record<string, string> = {
  cash: "Cash",
  mobile_money: "Mobile money",
  card: "Card",
  bank_transfer: "Bank transfer",
};

export default async function SalesPage() {
  const session = await requireSection("sales");
  const sales = await listSales(session.pharmacyId);
  const c = session.currency;

  return (
    <div>
      <PageHeader title="Sales & Orders" description="Every completed sale, newest first. Refunds and pending orders are the next phase." />
      <Card title={`Transactions (${sales.length}${sales.length === 200 ? "+" : ""})`}>
        {sales.length === 0 ? (
          <Empty>No sales yet. Completed sales from the Point of Sale appear here.</Empty>
        ) : (
          <div className="-mx-5 overflow-x-auto">
            <table className="min-w-full text-sm">
              <thead>
                <tr className="border-b border-slate-100 text-left text-xs uppercase tracking-wide text-muted">
                  <th className="px-5 py-2.5 font-medium">Reference</th>
                  <th className="px-3 py-2.5 font-medium">Date</th>
                  <th className="px-3 py-2.5 font-medium">Cashier</th>
                  <th className="px-3 py-2.5 font-medium">Items</th>
                  <th className="px-3 py-2.5 font-medium">Payment</th>
                  <th className="px-3 py-2.5 font-medium">Total</th>
                  <th className="px-5 py-2.5 font-medium">Status</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {sales.map((s) => (
                  <tr key={s.id}>
                    <td className="px-5 py-3 font-mono text-xs">{s.reference}</td>
                    <td className="px-3 py-3 whitespace-nowrap">{formatDateTime(s.created_at)}</td>
                    <td className="px-3 py-3">{s.cashier ?? "—"}</td>
                    <td className="px-3 py-3">{s.items}</td>
                    <td className="px-3 py-3">
                      {(s.methods ?? "")
                        .split(", ")
                        .filter(Boolean)
                        .map((m) => METHOD_LABELS[m] ?? m)
                        .join(", ") || "—"}
                    </td>
                    <td className="px-3 py-3 font-semibold">{formatMoney(s.total, c)}</td>
                    <td className="px-5 py-3">
                      <Badge tone={s.status === "completed" ? "good" : "neutral"}>{s.status}</Badge>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Card>
    </div>
  );
}
