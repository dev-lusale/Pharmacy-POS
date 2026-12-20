"use server";

import { revalidatePath } from "next/cache";
import { requireSection } from "@/lib/guard";
import { withTransaction } from "@/lib/db";
import type { FormState } from "@/app/actions/auth";
import { canAccess } from "@/lib/permissions";
import { getBusinessType } from "@/lib/business";

const DATE = /^\d{4}-\d{2}-\d{2}$/;

function text(formData: FormData, name: string): string {
  return String(formData.get(name) ?? "").trim();
}

function number(formData: FormData, name: string): number | null {
  const raw = text(formData, name);
  if (raw === "") return null;
  const value = Number(raw);
  return Number.isFinite(value) ? value : NaN;
}

export async function createProductAction(_prev: FormState, formData: FormData): Promise<FormState> {
  const session = await requireSection("products");
  if (!canAccess(session.role, "products")) return { error: "You do not have permission." };
  const type = getBusinessType(session.businessType);

  // Common fields
  const name = text(formData, "name");
  const sku = text(formData, "sku");
  const sellingPrice = number(formData, "sellingPrice");
  const minStock = number(formData, "minStock") ?? 0;
  const category = text(formData, "category") || null;
  const brandName = text(formData, "brandName") || null;
  const barcode = text(formData, "barcode") || null;
  const description = text(formData, "description") || null;

  if (name.length < 2) return { error: "Enter the product name." };
  if (sku.length < 2) return { error: "Enter a product code (SKU)." };
  if (sellingPrice === null || Number.isNaN(sellingPrice) || sellingPrice < 0) {
    return { error: "Enter a valid selling price." };
  }
  if (!Number.isInteger(minStock) || minStock < 0) return { error: "Minimum stock must be a whole number." };
  if (category && !type.categories.includes(category)) return { error: "Choose a category from the list." };

  // Business-specific fields
  const columns: Record<string, string | null> = {
    generic_name: null,
    manufacturer: null,
    dosage_form: null,
    strength: null,
    pack_size: null,
  };
  const attributes: Record<string, string> = {};
  for (const field of type.fields) {
    const value = text(formData, field.key);
    if (field.required && !value) return { error: `Enter ${field.label.toLowerCase()}.` };
    if (!value) continue;
    if (field.store.kind === "column") columns[field.store.column] = value;
    else attributes[field.store.key] = value;
  }

  // Prescription class (pharmacy only)
  let prescriptionClass = "otc";
  if (type.prescriptionClasses) {
    const chosen = text(formData, "prescriptionClass") || "otc";
    if (!type.prescriptionClasses.some((c) => c.value === chosen)) return { error: "Choose a valid prescription class." };
    prescriptionClass = chosen;
  }

  // Opening batch (optional, but required before the product can be sold)
  const batchNumber = text(formData, "batchNumber");
  const batchQuantity = number(formData, "batchQuantity");
  const purchasePrice = number(formData, "purchasePrice") ?? 0;
  const expiryDate = text(formData, "expiryDate");
  const manufacturedOn = text(formData, "manufacturedOn") || null;
  const supplier = text(formData, "supplier") || null;
  const hasBatch = Boolean(batchNumber || batchQuantity || expiryDate);

  if (hasBatch) {
    if (!batchNumber) return { error: "Enter the batch number." };
    if (!batchQuantity || batchQuantity <= 0 || !Number.isInteger(batchQuantity)) {
      return { error: "Enter the quantity received as a whole number." };
    }
    if (purchasePrice < 0) return { error: "Purchase price cannot be negative." };
    if (type.batch.expiry === "required" && !expiryDate) return { error: "Enter the expiry date for this batch." };
    if (expiryDate && !DATE.test(expiryDate)) return { error: "Enter a valid expiry date." };
    if (expiryDate && new Date(expiryDate) <= new Date(new Date().toDateString())) {
      return { error: "The expiry date must be in the future. Expired stock cannot be added for sale." };
    }
  }

  try {
    await withTransaction(async (client) => {
      const product = await client.query<{ id: string }>(
        `INSERT INTO products
           (pharmacy_id, name, generic_name, brand_name, category, manufacturer, barcode, sku,
            dosage_form, strength, pack_size, selling_price, min_stock, prescription_class, description, attributes)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14, $15, $16)
         RETURNING id`,
        [
          session.pharmacyId,
          name,
          columns.generic_name,
          brandName,
          category,
          columns.manufacturer,
          barcode,
          sku,
          columns.dosage_form,
          columns.strength,
          columns.pack_size,
          sellingPrice,
          minStock,
          prescriptionClass,
          description,
          JSON.stringify(attributes),
        ],
      );
      const productId = product.rows[0].id;

      if (hasBatch) {
        const batch = await client.query<{ id: string }>(
          `INSERT INTO batches
             (pharmacy_id, product_id, batch_number, quantity, purchase_price, manufactured_on, expiry_date, supplier)
           VALUES ($1, $2, $3, $4, $5, $6, $7, $8) RETURNING id`,
          [
            session.pharmacyId,
            productId,
            batchNumber,
            batchQuantity,
            purchasePrice,
            manufacturedOn,
            expiryDate || null,
            supplier,
          ],
        );
        await client.query(
          `INSERT INTO stock_movements
             (pharmacy_id, product_id, batch_id, quantity_change, movement_type, reference, user_id)
           VALUES ($1, $2, $3, $4, 'receipt', 'Opening stock', $5)`,
          [session.pharmacyId, productId, batch.rows[0].id, batchQuantity, session.userId],
        );
      }

      await client.query(
        `INSERT INTO audit_logs (pharmacy_id, user_id, action, entity, entity_id, details)
         VALUES ($1, $2, 'product.created', 'product', $3, $4)`,
        [session.pharmacyId, session.userId, productId, JSON.stringify({ name, sku, businessType: type.key })],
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
