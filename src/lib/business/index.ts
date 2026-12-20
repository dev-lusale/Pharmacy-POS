import type { BusinessType, FieldDef } from "@/lib/business/types";
import { pharmacy } from "@/lib/business/pharmacy";
import { agro } from "@/lib/business/agro";
import { cosmetics } from "@/lib/business/cosmetics";

export type { BusinessType, FieldDef } from "@/lib/business/types";

/** Every business type the platform supports. Add new types here. */
export const BUSINESS_TYPES: readonly BusinessType[] = [pharmacy, agro, cosmetics];

export const DEFAULT_BUSINESS_TYPE = pharmacy.key;

export function isBusinessTypeKey(key: string): boolean {
  return BUSINESS_TYPES.some((t) => t.key === key);
}

/** Returns the configuration for a business type. Unknown keys fall back to the default. */
export function getBusinessType(key: string | null | undefined): BusinessType {
  return BUSINESS_TYPES.find((t) => t.key === key) ?? pharmacy;
}

/** Shape of a product row as read from the database, used to build display details. */
export type ProductDetailRow = {
  generic_name?: string | null;
  brand_name?: string | null;
  manufacturer?: string | null;
  dosage_form?: string | null;
  strength?: string | null;
  pack_size?: string | null;
  attributes?: Record<string, unknown> | null;
};

export function fieldValue(row: ProductDetailRow, field: FieldDef): string {
  if (field.store.kind === "column") {
    const value = row[field.store.column];
    return typeof value === "string" ? value : "";
  }
  const value = row.attributes?.[field.store.key];
  return typeof value === "string" ? value : "";
}

/** Descriptive line for a product, e.g. "Shade 04 Warm Beige · 50 ml". Only fields marked showInLine. */
export function productDetails(type: BusinessType, row: ProductDetailRow): string {
  return type.fields
    .filter((f) => f.showInLine)
    .map((f) => fieldValue(row, f))
    .filter(Boolean)
    .join(" · ");
}
