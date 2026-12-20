"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { requireSession } from "@/lib/auth";
import { query } from "@/lib/db";
import type { FormState } from "@/app/actions/auth";
import { isBusinessTypeKey } from "@/lib/business";

const schema = z.object({
  name: z.string().trim().min(2, "Enter the business name."),
  phone: z.string().trim().max(30).optional(),
  address: z.string().trim().max(300).optional(),
  businessType: z.string().refine(isBusinessTypeKey, "Choose a valid business type."),
  taxEnabled: z.boolean(),
  taxRate: z.number().min(0, "Tax rate cannot be negative.").max(100, "Tax rate cannot exceed 100."),
});

/**
 * Owner-only. Changing the business type changes which fields and sales rules apply from now on.
 * Existing products keep their stored values, and sales and stock history are never altered.
 */
export async function updateBusinessAction(_prev: FormState, formData: FormData): Promise<FormState> {
  const session = await requireSession();
  if (session.role !== "owner") return { error: "Only the owner can change business settings." };

  const parsed = schema.safeParse({
    name: formData.get("name"),
    phone: formData.get("phone") || undefined,
    address: formData.get("address") || undefined,
    businessType: formData.get("businessType"),
    taxEnabled: formData.get("taxEnabled") === "on",
    taxRate: Number(formData.get("taxRate") || 0),
  });
  if (!parsed.success) return { error: parsed.error.issues[0]?.message ?? "Check the form." };
  const d = parsed.data;

  const before = await query<{ business_type: string }>(
    `SELECT business_type FROM pharmacies WHERE id = $1`,
    [session.pharmacyId],
  );
  const previousType = before[0]?.business_type ?? "pharmacy";

  await query(
    `UPDATE pharmacies
        SET name = $2, phone = $3, address = $4, business_type = $5, tax_enabled = $6, tax_rate = $7
      WHERE id = $1`,
    [session.pharmacyId, d.name, d.phone || null, d.address || null, d.businessType, d.taxEnabled, d.taxRate],
  );
  await query(
    `INSERT INTO audit_logs (pharmacy_id, user_id, action, entity, entity_id, details)
     VALUES ($1, $2, 'settings.updated', 'pharmacy', $1, $3)`,
    [
      session.pharmacyId,
      session.userId,
      JSON.stringify({ from: previousType, to: d.businessType, taxEnabled: d.taxEnabled, taxRate: d.taxRate }),
    ],
  );

  revalidatePath("/settings", "layout");
  return { ok: true };
}
