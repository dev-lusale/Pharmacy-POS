import type { Metadata } from "next";
import { requireSection } from "@/lib/guard";
import { queryOne } from "@/lib/db";
import { getBusinessType } from "@/lib/business";
import { PosTerminal } from "@/components/pos/pos-terminal";
import { PageHeader } from "@/components/ui";

export const metadata: Metadata = { title: "Point of Sale" };

export default async function PosPage() {
  const session = await requireSection("pos");
  const tax = await queryOne<{ tax_enabled: boolean; tax_rate: string }>(
    `SELECT tax_enabled, tax_rate FROM pharmacies WHERE id = $1`,
    [session.pharmacyId],
  );
  const type = getBusinessType(session.businessType);

  return (
    <div>
      <PageHeader
        title="Point of Sale"
        description={
          type.key === "pharmacy"
            ? "Search by name, SKU or barcode. Expired and out-of-stock medicines cannot be sold."
            : "Search by name, SKU or barcode. Expired and out-of-stock items cannot be sold."
        }
      />
      <PosTerminal
        currency={session.currency}
        taxEnabled={Boolean(tax?.tax_enabled)}
        taxRate={Number(tax?.tax_rate ?? 0)}
        cashier={session.name}
        pharmacyName={session.pharmacyName}
        business={{
          label: type.label,
          prescriptionCheck: type.sales.prescriptionCheck,
          buyerCategories: type.sales.buyerDetailsForCategories,
        }}
      />
    </div>
  );
}
