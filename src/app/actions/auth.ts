"use server";

import { redirect } from "next/navigation";
import { z } from "zod";
import { createSession, destroySession, hashPassword, verifyPassword } from "@/lib/auth";
import { query, queryOne, withTransaction } from "@/lib/db";
import { DEFAULT_BUSINESS_TYPE, isBusinessTypeKey } from "@/lib/business";

export type FormState = { error?: string; ok?: boolean } | undefined;

const loginSchema = z.object({
  email: z.string().trim().toLowerCase().email("Enter a valid email address."),
  password: z.string().min(1, "Enter your password."),
});

export async function loginAction(_prev: FormState, formData: FormData): Promise<FormState> {
  const parsed = loginSchema.safeParse({
    email: formData.get("email"),
    password: formData.get("password"),
  });
  if (!parsed.success) {
    return { error: parsed.error.issues[0]?.message ?? "Check your details and try again." };
  }

  const user = await queryOne<{ id: string; password_hash: string; active: boolean }>(
    `SELECT id, password_hash, active FROM users WHERE email = $1`,
    [parsed.data.email],
  );
  // Same message for unknown email and wrong password, so accounts cannot be guessed.
  const valid =
    user && user.active && (await verifyPassword(parsed.data.password, user.password_hash));
  if (!user || !valid) {
    return { error: "Email or password is incorrect." };
  }

  await query(`UPDATE users SET last_login_at = now() WHERE id = $1`, [user.id]);
  await createSession(user.id);
  redirect("/overview");
}

const registerSchema = z.object({
  pharmacyName: z.string().trim().min(2, "Enter the pharmacy name."),
  ownerName: z.string().trim().min(2, "Enter your full name."),
  email: z.string().trim().toLowerCase().email("Enter a valid email address."),
  businessType: z.string().refine(isBusinessTypeKey, "Choose a business type.").default(DEFAULT_BUSINESS_TYPE),
  password: z
    .string()
    .min(10, "Use at least 10 characters.")
    .regex(/[A-Za-z]/, "Include at least one letter.")
    .regex(/[0-9]/, "Include at least one number."),
});

export async function registerAction(_prev: FormState, formData: FormData): Promise<FormState> {
  const parsed = registerSchema.safeParse({
    pharmacyName: formData.get("pharmacyName"),
    ownerName: formData.get("ownerName"),
    businessType: formData.get("businessType") || DEFAULT_BUSINESS_TYPE,
    email: formData.get("email"),
    password: formData.get("password"),
  });
  if (!parsed.success) {
    return { error: parsed.error.issues[0]?.message ?? "Check the form and try again." };
  }

  const existing = await queryOne(`SELECT 1 FROM users WHERE email = $1`, [parsed.data.email]);
  if (existing) {
    return { error: "An account with this email already exists. Try signing in." };
  }

  const passwordHash = await hashPassword(parsed.data.password);
  const userId = await withTransaction(async (client) => {
    const pharmacy = await client.query<{ id: string }>(
      `INSERT INTO pharmacies (name, email, business_type) VALUES ($1, $2, $3) RETURNING id`,
      [parsed.data.pharmacyName, parsed.data.email, parsed.data.businessType],
    );
    const pharmacyId = pharmacy.rows[0].id;
    const user = await client.query<{ id: string }>(
      `INSERT INTO users (pharmacy_id, name, email, password_hash, role)
       VALUES ($1, $2, $3, $4, 'owner') RETURNING id`,
      [pharmacyId, parsed.data.ownerName, parsed.data.email, passwordHash],
    );
    await client.query(
      `INSERT INTO audit_logs (pharmacy_id, user_id, action, entity, entity_id)
       VALUES ($1, $2, 'pharmacy.registered', 'pharmacy', $3)`,
      [pharmacyId, user.rows[0].id, pharmacyId],
    );
    return user.rows[0].id;
  });

  await createSession(userId);
  redirect("/overview");
}

export async function logoutAction() {
  await destroySession();
  redirect("/login");
}
