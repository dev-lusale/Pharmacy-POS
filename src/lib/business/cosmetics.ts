import type { BusinessType } from "@/lib/business/types";

export const cosmetics: BusinessType = {
  key: "cosmetics",
  label: "Cosmetics shop",
  description: "Beauty, skincare, perfume and hair products with shades, sizes and variants.",
  categoryLabel: "Product category",
  categories: ["Skincare", "Haircare", "Fragrances", "Makeup", "Bath & body", "Accessories", "Other"],
  fields: [
    { key: "shade", label: "Shade", store: { kind: "attribute", key: "shade" }, placeholder: "e.g. 04 Warm Beige", showInLine: true },
    { key: "packSize", label: "Size", store: { kind: "column", column: "pack_size" }, placeholder: "e.g. 50 ml", showInLine: true },
    { key: "variant", label: "Variant / scent", store: { kind: "attribute", key: "variant" }, placeholder: "e.g. Vanilla, Oily skin", showInLine: true },
    { key: "manufacturer", label: "Manufacturer", store: { kind: "column", column: "manufacturer" } },
  ],
  batch: { expiry: "optional" },
  sales: { prescriptionCheck: false, buyerDetailsForCategories: [] },
};
