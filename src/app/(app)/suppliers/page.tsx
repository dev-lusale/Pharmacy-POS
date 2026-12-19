import type { Metadata } from "next";
import { requireSection } from "@/lib/guard";
import { ComingSoon } from "@/components/coming-soon";

export const metadata: Metadata = { title: "Suppliers" };

export default async function SuppliersPage() {
  await requireSection("suppliers");
  return (
    <ComingSoon
      title="Suppliers"
      description="Manage suppliers, purchase orders and deliveries."
      phase="Phase 5"
      planned={[
        "Supplier registration and contact details",
        "Purchase orders and stock deliveries that create batches",
        "Supplier invoices and outstanding balances",
        "Purchase history and supplier transaction reports",
      ]}
    />
  );
}
