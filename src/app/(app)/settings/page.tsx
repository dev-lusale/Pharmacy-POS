import type { Metadata } from "next";
import { requireSection } from "@/lib/guard";
import { ComingSoon } from "@/components/coming-soon";

export const metadata: Metadata = { title: "Settings" };

export default async function SettingsPage() {
  await requireSection("settings");
  return (
    <ComingSoon
      title="Settings"
      description="Business details, tax rules and receipt printing."
      phase="the next round"
      planned={[
        "Pharmacy name, phone, address and receipt details",
        "Configurable VAT: turn it on and set the rate (never hardcoded)",
        "Payment methods and default currency (ZMW)",
        "Timezone (Africa/Lusaka by default)",
      ]}
    />
  );
}
