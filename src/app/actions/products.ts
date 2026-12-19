"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { requireSection } from "@/lib/guard";
import { withTransaction } from "@/lib/db";
import type { FormState } from "@/app/actions/auth";
import { canAccess } from "@/lib/permissions";

const optionalText = z
  .string()
  .trim()
  .transform((v) => (v === "" ? undefined : v));

const productSchema = z.object({
  name: z.string().trim().min(2, "Enter the medicine name."),
  genericName: optionalText,
  brandName: optionalText,
  category: optionalText,
  manufacturer: optionalText,
  barcode: optionalText,
  sku: z.string().trim().min(2, "Enter a product code (SKU)."),
  dosageForm: optionalText,
  strength: optionalText,
  packSize: optionalText,
  sellingPrice: z.coerce.number().min(0, "Selling price cannot be negative."),
  minStock: z.coerce.number().int().min(0, "Minimum stock cannot be negative."),
  prescriptionClass: z.enum(["otc", "prescription", "controlled"]),
  description: optionalText,
  // Opening batch (optional, but needed before the product can be sold)
  batchNumber: optionalText,
  batchQuantity: z.coerce.number().int().min(0).optional(),
  purchasePrice: z.coerce.number().min(0).optional(),
  expiryDate: optionalText,
  manufacturedOn: optionalText,
  supplier: optionalText,
});

export async function createProductAction(_prev: FormState, formData: FormData): Promise<FormState> {
  const session = await requireSection("products");
  if (!canAccess(session.role, "products")) return { error: "You do not have permission." };

  const parsed = productSchema.safeParse(Object.fromEntries(formData));
  if (!parsed.success) {
    return { error: parsed.error.issues[0]?.message ?? "Check the form and try again." };
  }
  const d = parsed.data;

  const hasBatch = Boolean(d.batchNumber || d.batchQuantity || d.expiryDate);
  if (hasBatch) {
    if (!d.batchNumber) return { error: "Enter the batch number." };
    if (!d.expiryDate || !/^\d{4}-\d{2}-\d{2}$/.test(d.expiryDate)) {
      return { error: "Enter a valid expiry date." };
    }
    if (new Date(d.expiryDate) <= new Date(new Date().toDateString())) {
      return { error: "The expiry date must be in the future. Expired stock cannot be added for sale." };
    }
    if (!d.batchQuantity || d.batchQuantity <= 0) return { error: "Enter the quantity received." };
  }

  try {
    await withTransaction(async (client) => {
      const product = await client.query<{ id: string }>(
        `INSERT INTO products
           (pharmacy_id, name, generic_name, brand_name, category, manufacturer, barcode, sku,
            dosage_form, strength, pack_size, selling_price, min_stock, prescription_class, description)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14, $15)
         RETURNING id`,
        [
          session.pharmacyId,
          d.name,
          d.genericName ?? null,
          d.brandName ?? null,
          d.category ?? null,
          d.manufacturer ?? null,
          d.barcode ?? null,
          d.sku,
          d.dosageForm ?? null,
          d.strength ?? null,
          d.packSize ?? null,
          d.sellingPrice,
          d.minStock,
          d.prescriptionClass,
          d.description ?? null,
        ],
      );
      const productId = product.rows[0].id;

      if (hasBatch && d.batchNumber && d.expiryDate && d.batchQuantity) {
        const batch = await client.query<{ id: string }>(
          `INSERT INTO batches
             (pharmacy_id, product_id, batch_number, quantity, purchase_price, manufactured_on, expiry_date, supplier)
           VALUES ($1, $2, $3, $4, $5, $6, $7, $8) RETURNING id`,
          [
            session.pharmacyId,
            productId,
            d.batchNumber,
            d.batchQuantity,
            d.purchasePrice ?? 0,
            d.manufacturedOn ?? null,
            d.expiryDate,
            d.supplier ?? null,
          ],
        );
        await client.query(
          `INSERT INTO stock_movements
             (pharmacy_id, product_id, batch_id, quantity_change, movement_type, reference, user_id)
           VALUES ($1, $2, $3, $4, 'receipt', 'Opening stock', $5)`,
          [session.pharmacyId, productId, batch.rows[0].id, d.batchQuantity, session.userId],
        );
      }

      await client.query(
        `INSERT INTO audit_logs (pharmacy_id, user_id, action, entity, entity_id, details)
         VALUES ($1, $2, 'product.created', 'product', $3, $4)`,
        [session.pharmacyId, session.userId, productId, JSON.stringify({ name: d.name, sku: d.sku })],
      );
    });
  } catch (error) {
    const message = error instanceof Error ? error.message : "";
    if (message.includes("products_sku_unique")) return { error: "This product code (SKU) already exists." };
    if (message.includes("products_barcode_unique")) return { error: "This barcode is already registered." };
    if (message.includes("batches_unique_number")) return { error: "This batch number already exists for the product." };
    throw error;
  }

  revalidatePath("/products");
  revalidatePath("/pos");
  return { ok: true };
}
