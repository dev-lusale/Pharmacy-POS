// Business-type configuration. Plain data only, so it can be used on the server and in the browser.
//
// A business type (pharmacy, agro shop, cosmetics shop, ...) changes which product fields, categories,
// batch rules and sale checks apply. The POS, inventory and reports code stays the same for every type.
// To add a new business type: create one file that exports a BusinessType, then register it in index.ts.

/** Where a type-specific product value is stored. Columns are shared; attributes are per-type extras. */
export type FieldStore =
  | { kind: "column"; column: "generic_name" | "brand_name" | "manufacturer" | "dosage_form" | "strength" | "pack_size" }
  | { kind: "attribute"; key: string };

export type FieldDef = {
  /** Form field name and key used in the product record. Must be unique within the type. */
  key: string;
  label: string;
  store: FieldStore;
  required?: boolean;
  placeholder?: string;
  /** Show this value on the POS cart, receipt and sales history (e.g. shade, size). */
  showInLine?: boolean;
};

export type BatchRule = {
  /** required: every batch needs an expiry date. optional: may be left blank. none: expiry is not tracked. */
  expiry: "required" | "optional" | "none";
};

export type BusinessType = {
  key: string;
  label: string;
  description: string;
  /** Label for the product category field, e.g. "Category" or "Product type". */
  categoryLabel: string;
  /** Inventory classifications offered for products of this type. */
  categories: string[];
  /** Type-specific fields, shown in the product form in this order. */
  fields: FieldDef[];
  batch: BatchRule;
  /** Prescription classes (pharmacy only). Omit for types with no prescription controls. */
  prescriptionClasses?: { value: string; label: string }[];
  sales: {
    /** Show a pharmacist prescription check at checkout when a prescription item is in the cart. */
    prescriptionCheck: boolean;
    /** Categories where the buyer's name must be recorded on the sale. */
    buyerDetailsForCategories: string[];
  };
};
