import { requireSession } from "@/lib/auth";
import { allowedSections, ROLE_LABELS } from "@/lib/permissions";
import { isDatabaseConfigured } from "@/lib/db";
import { logoutAction } from "@/app/actions/auth";
import { AppSidebar } from "@/components/app/sidebar";
import { DatabaseNotice } from "@/components/db-notice";

export default async function AppLayout({ children }: { children: React.ReactNode }) {
  if (!isDatabaseConfigured()) return <DatabaseNotice />;
  const session = await requireSession();
  const sections = allowedSections(session.role);

  return (
    <div className="min-h-screen">
      <AppSidebar
        allowed={sections.map((s) => s.key)}
        pharmacyName={session.pharmacyName}
        userName={session.name}
        roleLabel={ROLE_LABELS[session.role]}
        logout={logoutAction}
      />
      <main className="min-h-screen p-4 sm:p-6 lg:ml-64 lg:p-8">{children}</main>
    </div>
  );
}
