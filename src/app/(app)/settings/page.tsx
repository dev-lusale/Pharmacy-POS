import type { Metadata } from "next";
import { requireSection } from "@/lib/guard";
import { queryOne } from "@/lib/db";
import { BUSINESS_TYPES } from "@/lib/business";
import { BusinessForm } from "@/components/settings/business-form";
import { PageHeader } from "@/components/ui";

export const metadata: Metadata = { title: "Settings" };

export default async function SettingsPage() {
  const session = await requireSection("settings");
  const row = await queryOne<{
    name: string;
    phone: string | null;
    address: string | null;
    business_type: string;
    tax_enabled: boolean;
    tax_rate: string;
  }>(
    `SELECT name, phone, address, business_type, tax_enabled, tax_rate FROM pharmacies WHERE id = $1`,
    [session.pharmacyId],
  );

  return (
    <div className="space-y-6">
      <PageHeader title="Settings" description="Business details, business type and tax. Only the owner can change these." />
      <BusinessForm
        initial={{
          name: row?.name ?? "",
          phone: row?.phone ?? "",
          address: row?.address ?? "",
          businessType: row?.business_type ?? "pharmacy",
          taxEnabled: Boolean(row?.tax_enabled),
          taxRate: Number(row?.tax_rate ?? 0),
        }}
        options={BUSINESS_TYPES.map((t) => ({ key: t.key, label: t.label, description: t.description }))}
        readOnly={session.role !== "owner"}
      />
    </div>
  );
}
