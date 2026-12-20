import type { BusinessType } from "@/lib/business/types";

export const pharmacy: BusinessType = {
  key: "pharmacy",
  label: "Pharmacy",
  description: "Medicines with batches, expiry dates, dosage, strengths and prescription controls.",
  categoryLabel: "Category",
  categories: [
    "Analgesics",
    "Antibiotics",
    "Antihypertensives",
    "Antidiabetics",
    "Vitamins & supplements",
    "First aid",
    "Medical devices",
    "Other",
  ],
  fields: [
    { key: "genericName", label: "Generic name", store: { kind: "column", column: "generic_name" } },
    { key: "strength", label: "Strength", store: { kind: "column", column: "strength" }, placeholder: "e.g. 500mg", showInLine: true },
    { key: "dosageForm", label: "Dosage form", store: { kind: "column", column: "dosage_form" }, placeholder: "Tablet, syrup, cream…", showInLine: true },
    { key: "manufacturer", label: "Manufacturer", store: { kind: "column", column: "manufacturer" } },
    { key: "packSize", label: "Pack size", store: { kind: "column", column: "pack_size" }, placeholder: "e.g. 10 tablets", showInLine: true },
  ],
  batch: { expiry: "required" },
  prescriptionClasses: [
    { value: "otc", label: "Over the counter" },
    { value: "prescription", label: "Prescription only" },
    { value: "controlled", label: "Controlled" },
  ],
  sales: { prescriptionCheck: true, buyerDetailsForCategories: [] },
};
