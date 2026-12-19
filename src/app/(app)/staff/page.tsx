import type { Metadata } from "next";
import { requireSection } from "@/lib/guard";
import { ComingSoon } from "@/components/coming-soon";

export const metadata: Metadata = { title: "Staff & Permissions" };

export default async function StaffPage() {
  await requireSection("staff");
  return (
    <ComingSoon
      title="Staff & Permissions"
      description="Add staff and control what each role can open."
      phase="Phase 7"
      planned={[
        "Invite and deactivate staff for your pharmacy",
        "Roles: Pharmacy Owner, Pharmacist, Cashier, Inventory Manager",
        "Permission-based navigation (already enforced on the server for the four roles)",
        "Audit log viewer for sensitive actions",
      ]}
    />
  );
}
