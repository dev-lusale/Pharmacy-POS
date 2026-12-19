import type { Metadata } from "next";
import { requireSection } from "@/lib/guard";
import { ComingSoon } from "@/components/coming-soon";

export const metadata: Metadata = { title: "Subscriptions" };

export default async function SubscriptionsPage() {
  await requireSection("subscriptions");
  return (
    <ComingSoon
      title="Subscriptions"
      description="Your Pharmly plan and billing."
      phase="Phase 7"
      planned={[
        "Current plan and subscription expiry date",
        "Monthly and annual billing (no payment is taken yet)",
        "Platform administrator view of all pharmacies, activation and plans",
      ]}
    />
  );
}
