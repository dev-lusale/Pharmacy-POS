import type { Metadata } from "next";
import { isDatabaseConfigured } from "@/lib/db";
import { DatabaseNotice } from "@/components/db-notice";
import { AuthForm } from "@/components/auth/auth-form";
import { registerAction } from "@/app/actions/auth";

export const metadata: Metadata = { title: "Register your pharmacy" };

export const dynamic = "force-dynamic";

export default async function SetupPage() {
  if (!isDatabaseConfigured()) return <DatabaseNotice />;
  return <AuthForm action={registerAction} mode="register" />;
}
