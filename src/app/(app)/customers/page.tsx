import type { Metadata } from "next";
import { requireSection } from "@/lib/guard";
import { ComingSoon } from "@/components/coming-soon";

export const metadata: Metadata = { title: "Customers" };

export default async function CustomersPage() {
  await requireSection("customers");
  return (
    <ComingSoon
      title="Customers"
      description="Register customers and attach them to sales."
      phase="Phase 5"
      planned={[
        "Customer name, phone (Zambian formats), email and address",
        "Purchase history and total purchases per customer",
        "Attaching a customer to a sale at checkout",
        "Credit sales and outstanding balances, if enabled for the pharmacy",
      ]}
    />
  );
}
