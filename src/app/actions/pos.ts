"use server";

import { randomBytes } from "node:crypto";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { requireSection } from "@/lib/guard";
import { withTransaction, query } from "@/lib/db";
import { canAccess } from "@/lib/permissions";
import { getBusinessType, productDetails, type ProductDetailRow } from "@/lib/business";

const checkoutSchema = z.object({
  items: z
    .array(
      z.object({
        productId: z.string().uuid(),
        quantity: z.number().int().min(1, "Quantity must be at least 1.").max(1000),
      }),
    )
    .min(1, "Add at least one item to the cart."),
  payments: z
    .array(
      z.object({
        method: z.enum(["cash", "mobile_money", "card", "bank_transfer"]),
        amount: z.number().positive("Payment amounts must be more than zero."),
        reference: z.string().trim().max(100).optional(),
      }),
    )
    .min(1, "Select a payment method."),
  discount: z.number().min(0, "Discount cannot be negative.").default(0),
  customerId: z.string().uuid().optional(),
  buyerName: z.string().trim().max(120).optional(),
  prescriptionChecked: z.boolean().optional(),
});

export type CheckoutInput = z.input<typeof checkoutSchema>;

export type CheckoutResult =
  | { ok: true; reference: string; total: number; change: number }
  | { ok: false; error: string };

/** Errors whose message is safe to show to the cashier. Anything else is logged, not shown. */
class SaleError extends Error {}

// Money is handled in integer ngwee (1/100 of a kwacha) so rounding cannot drift.
const toNgwee = (value: number) => Math.round(value * 100);
const fromNgwee = (value: number) => value / 100;

function makeReference(): string {
  const stamp = new Date().toISOString().slice(0, 10).replace(/-/g, "");
  return `PHR-${stamp}-${randomBytes(3).toString("hex").toUpperCase()}`;
}

type Line = {
  productId: string;
  productName: string;
  details: string;
  batchId: string;
  batchNumber: string;
  quantity: number;
  unitPriceNgwee: number;
  unitCostNgwee: number;
};

type ProductRow = ProductDetailRow & {
  id: string;
  name: string;
  selling_price: string;
  active: boolean;
  category: string | null;
  prescription_class: string;
};

export async function checkoutAction(input: CheckoutInput): Promise<CheckoutResult> {
  const session = await requireSection("pos");
  if (!canAccess(session.role, "pos")) {
    return { ok: false, error: "You do not have permission to sell." };
  }
  const type = getBusinessType(session.businessType);

  const parsed = checkoutSchema.safeParse(input);
  if (!parsed.success) {
    return { ok: false, error: parsed.error.issues[0]?.message ?? "Invalid sale." };
  }
  const { payments, customerId } = parsed.data;
  const buyerName = parsed.data.buyerName?.trim() || undefined;

  // Combine duplicate lines for the same product so FEFO allocation sees the full quantity.
  const merged = new Map<string, number>();
  for (const item of parsed.data.items) {
    merged.set(item.productId, (merged.get(item.productId) ?? 0) + item.quantity);
  }

  try {
    const result = await withTransaction(async (client) => {
      const pharmacy = await client.query<{ tax_enabled: boolean; tax_rate: string }>(
        `SELECT tax_enabled, tax_rate FROM pharmacies WHERE id = $1`,
        [session.pharmacyId],
      );
      const config = pharmacy.rows[0];

      if (customerId) {
        const customer = await client.query(
          `SELECT 1 FROM customers WHERE id = $1 AND pharmacy_id = $2`,
          [customerId, session.pharmacyId],
        );
        if (customer.rowCount === 0) throw new SaleError("Customer not found for this business.");
      }

      const lines: Line[] = [];
      let subtotalNgwee = 0;
      let costNgwee = 0;
      let needsPrescriptionCheck = false;
      const restrictedNames: string[] = [];

      for (const [productId, requested] of merged) {
        // Prices and rules come from the database, never from the browser.
        const product = await client.query<ProductRow>(
          `SELECT id, name, selling_price, active, category, prescription_class,
                  generic_name, brand_name, manufacturer, dosage_form, strength, pack_size, attributes
             FROM products WHERE id = $1 AND pharmacy_id = $2`,
          [productId, session.pharmacyId],
        );
        const p = product.rows[0];
        if (!p || !p.active) throw new SaleError("A selected item is no longer available.");

        if (p.prescription_class && p.prescription_class !== "otc") needsPrescriptionCheck = true;
        if (p.category && type.sales.buyerDetailsForCategories.includes(p.category)) {
          restrictedNames.push(p.name);
        }

        // FEFO: earliest expiry first. Batches with no expiry date are used last.
        // Expired batches are excluded so they can never be sold. FOR UPDATE stops two sales taking the same stock.
        const batches = await client.query<{
          id: string;
          batch_number: string;
          quantity: number;
          purchase_price: string;
        }>(
          `SELECT id, batch_number, quantity, purchase_price
             FROM batches
            WHERE pharmacy_id = $1 AND product_id = $2 AND quantity > 0
              AND (expiry_date IS NULL OR expiry_date >= (now() AT TIME ZONE 'Africa/Lusaka')::date)
            ORDER BY expiry_date ASC NULLS LAST, id ASC
            FOR UPDATE`,
          [session.pharmacyId, productId],
        );

        const available = batches.rows.reduce((sum, b) => sum + b.quantity, 0);
        if (available < requested) {
          throw new SaleError(
            available === 0
              ? `${p.name} is out of stock or all its batches have expired.`
              : `Only ${available} of ${p.name} available (you asked for ${requested}).`,
          );
        }

        const details = productDetails(type, p);
        let remaining = requested;
        const unitPriceNgwee = toNgwee(Number(p.selling_price));
        for (const batch of batches.rows) {
          if (remaining === 0) break;
          const take = Math.min(batch.quantity, remaining);
          const unitCostNgwee = toNgwee(Number(batch.purchase_price));
          lines.push({
            productId,
            productName: p.name,
            details,
            batchId: batch.id,
            batchNumber: batch.batch_number,
            quantity: take,
            unitPriceNgwee,
            unitCostNgwee,
          });
          subtotalNgwee += unitPriceNgwee * take;
          costNgwee += unitCostNgwee * take;
          await client.query(`UPDATE batches SET quantity = quantity - $1 WHERE id = $2`, [take, batch.id]);
          remaining -= take;
        }
      }

      // Business-specific checks
      if (type.sales.prescriptionCheck && needsPrescriptionCheck && !parsed.data.prescriptionChecked) {
        throw new SaleError("Confirm that a pharmacist has checked the prescription before selling prescription items.");
      }
      if (restrictedNames.length > 0 && !buyerName) {
        throw new SaleError(`Enter the buyer's name for: ${restrictedNames.join(", ")}.`);
      }

      const discountNgwee = Math.min(toNgwee(parsed.data.discount), subtotalNgwee);
      const taxableNgwee = subtotalNgwee - discountNgwee;
      const taxRate = config.tax_enabled ? Number(config.tax_rate) : 0;
      const taxNgwee = Math.round((taxableNgwee * taxRate) / 100);
      const totalNgwee = taxableNgwee + taxNgwee;

      // Payments must cover the total. Change is only given when cash is part of the payment.
      const paidNgwee = payments.reduce((sum, p) => sum + toNgwee(p.amount), 0);
      const hasCash = payments.some((p) => p.method === "cash");
      if (paidNgwee < totalNgwee) {
        throw new SaleError(
          `Payments of K ${fromNgwee(paidNgwee).toFixed(2)} do not cover the total of K ${fromNgwee(totalNgwee).toFixed(2)}.`,
        );
      }
      const changeNgwee = paidNgwee - totalNgwee;
      if (changeNgwee > 0 && !hasCash) {
        throw new SaleError("Change can only be given when part of the payment is cash.");
      }

      const reference = makeReference();
      const metadata: Record<string, unknown> = { businessType: type.key };
      if (buyerName) metadata.buyerName = buyerName;
      if (needsPrescriptionCheck) {
        metadata.prescriptionCheckedBy = session.userId;
        metadata.prescriptionCheckedByName = session.name;
      }

      const sale = await client.query<{ id: string }>(
        `INSERT INTO sales
           (pharmacy_id, reference, customer_id, cashier_id, status, subtotal, discount, tax, total, amount_paid, metadata)
         VALUES ($1, $2, $3, $4, 'completed', $5, $6, $7, $8, $9, $10) RETURNING id`,
        [
          session.pharmacyId,
          reference,
          customerId ?? null,
          session.userId,
          fromNgwee(subtotalNgwee),
          fromNgwee(discountNgwee),
          fromNgwee(taxNgwee),
          fromNgwee(totalNgwee),
          fromNgwee(paidNgwee),
          JSON.stringify(metadata),
        ],
      );
      const saleId = sale.rows[0].id;

      for (const line of lines) {
        await client.query(
          `INSERT INTO sale_items
             (pharmacy_id, sale_id, product_id, batch_id, product_name, batch_number,
              quantity, unit_price, unit_cost, line_total, details)
           VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11)`,
          [
            session.pharmacyId,
            saleId,
            line.productId,
            line.batchId,
            line.productName,
            line.batchNumber,
            line.quantity,
            fromNgwee(line.unitPriceNgwee),
            fromNgwee(line.unitCostNgwee),
            fromNgwee(line.unitPriceNgwee * line.quantity),
            line.details || null,
          ],
        );
        await client.query(
          `INSERT INTO stock_movements
             (pharmacy_id, product_id, batch_id, quantity_change, movement_type, reference, user_id)
           VALUES ($1, $2, $3, $4, 'sale', $5, $6)`,
          [session.pharmacyId, line.productId, line.batchId, -line.quantity, reference, session.userId],
        );
      }

      for (const p of payments) {
        await client.query(
          `INSERT INTO payments (pharmacy_id, sale_id, method, amount, reference)
           VALUES ($1, $2, $3, $4, $5)`,
          [session.pharmacyId, saleId, p.method, fromNgwee(toNgwee(p.amount)), p.reference ?? null],
        );
      }

      await client.query(
        `INSERT INTO audit_logs (pharmacy_id, user_id, action, entity, entity_id, details)
         VALUES ($1, $2, 'sale.completed', 'sale', $3, $4)`,
        [
          session.pharmacyId,
          session.userId,
          saleId,
          JSON.stringify({
            reference,
            total: fromNgwee(totalNgwee),
            costOfGoods: fromNgwee(costNgwee),
          }),
        ],
      );

      return {
        ok: true as const,
        reference,
        total: fromNgwee(totalNgwee),
        change: fromNgwee(changeNgwee),
      };
    });

    revalidatePath("/pos");
    revalidatePath("/products");
    revalidatePath("/sales");
    revalidatePath("/overview");
    return result;
  } catch (error) {
    if (error instanceof SaleError) {
      return { ok: false, error: error.message };
    }
    console.error("Checkout failed", error);
    return {
      ok: false,
      error: "The sale could not be completed. Nothing was charged and stock was not changed.",
    };
  }
}

export type SearchResult = {
  id: string;
  name: string;
  sku: string;
  barcode: string | null;
  selling_price: string;
  category: string | null;
  prescription_class: string;
  available: number;
  details: string;
  needsBuyer: boolean;
};

/** Product search for the POS: name, generic name, SKU or barcode. Shows sellable stock only. */
export async function searchProductsAction(term: string): Promise<SearchResult[]> {
  const session = await requireSection("pos");
  const type = getBusinessType(session.businessType);
  const q = term.trim();
  if (q.length < 1) return [];

  const rows = await query<
    ProductRow & { sku: string; barcode: string | null; available: number }
  >(
    `SELECT p.id, p.name, p.sku, p.barcode, p.selling_price, p.active, p.category, p.prescription_class,
            p.generic_name, p.brand_name, p.manufacturer, p.dosage_form, p.strength, p.pack_size, p.attributes,
            COALESCE(SUM(b.quantity) FILTER (
              WHERE b.quantity > 0 AND (b.expiry_date IS NULL OR b.expiry_date >= (now() AT TIME ZONE 'Africa/Lusaka')::date)
            ), 0)::int AS available
       FROM products p
       LEFT JOIN batches b ON b.product_id = p.id
      WHERE p.pharmacy_id = $1 AND p.active = true
        AND (p.name ILIKE $2 OR p.generic_name ILIKE $2 OR p.sku ILIKE $2 OR p.barcode = $3)
      GROUP BY p.id
      ORDER BY p.name
      LIMIT 12`,
    [session.pharmacyId, `%${q}%`, q],
  );

  return rows.map((r) => ({
    id: r.id,
    name: r.name,
    sku: r.sku,
    barcode: r.barcode,
    selling_price: r.selling_price,
    category: r.category,
    prescription_class: r.prescription_class,
    available: r.available,
    details: productDetails(type, r),
    needsBuyer: Boolean(r.category && type.sales.buyerDetailsForCategories.includes(r.category)),
  }));
}
