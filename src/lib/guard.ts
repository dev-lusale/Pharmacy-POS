import "server-only";
import { redirect } from "next/navigation";
import { requireSession, type Session } from "@/lib/auth";
import { allowedSections, canAccess, type SectionKey } from "@/lib/permissions";

/**
 * Signed-in user who may open one section. Otherwise sends them to the first section their role
 * does allow (never back to the same page, which would loop).
 */
export async function requireSection(section: SectionKey): Promise<Session> {
  const session = await requireSession();
  if (!canAccess(session.role, section)) {
    const fallback = allowedSections(session.role).find((s) => s.key !== section);
    redirect(fallback ? `${fallback.href}?denied=1` : "/login");
  }
  return session;
}
