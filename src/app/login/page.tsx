import type { Metadata } from "next";
import { isDatabaseConfigured } from "@/lib/db";
import { DatabaseNotice } from "@/components/db-notice";
import { AuthForm } from "@/components/auth/auth-form";
import { loginAction } from "@/app/actions/auth";

export const metadata: Metadata = { title: "Sign in" };

export const dynamic = "force-dynamic";

export default async function LoginPage() {
  if (!isDatabaseConfigured()) return <DatabaseNotice />;
  return <AuthForm action={loginAction} mode="login" />;
}
