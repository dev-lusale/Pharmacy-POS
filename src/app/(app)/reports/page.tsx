import type { Metadata } from "next";
import { requireSection } from "@/lib/guard";
import { ComingSoon } from "@/components/coming-soon";

export const metadata: Metadata = { title: "Reports & Analytics" };

export default async function ReportsPage() {
  await requireSection("reports");
  return (
    <ComingSoon
      title="Reports & Analytics"
      description="Sales, profit, stock and expiry reports with PDF and Excel export."
      phase="Phase 6"
      planned={[
        "Daily, weekly, monthly and annual sales reports",
        "Profit and loss, inventory valuation and stock movement",
        "Expiry reports, best-selling and slow-moving products",
        "Cashier performance and payment method breakdown",
        "Export to PDF and Excel",
      ]}
    />
  );
}
