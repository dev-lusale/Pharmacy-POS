import type { BusinessType } from "@/lib/business/types";

export const agro: BusinessType = {
  key: "agro",
  label: "Agro shop",
  description: "Agrochemicals, seeds, fertilisers and farming supplies, sold by packaging size and batch.",
  categoryLabel: "Product category",
  categories: [
    "Herbicides",
    "Insecticides",
    "Fungicides",
    "Fertilisers",
    "Seeds",
    "Animal feed",
    "Farming tools",
    "Other",
  ],
  fields: [
    { key: "manufacturer", label: "Manufacturer", store: { kind: "column", column: "manufacturer" } },
    { key: "packSize", label: "Packaging size", store: { kind: "column", column: "pack_size" }, placeholder: "e.g. 5 kg bag, 1 litre", showInLine: true },
    { key: "activeIngredient", label: "Active ingredient / formulation", store: { kind: "attribute", key: "activeIngredient" }, placeholder: "e.g. Glyphosate 360 g/l" },
  ],
  batch: { expiry: "required" },
  // Restricted agrochemicals need the buyer recorded on the sale.
  sales: { prescriptionCheck: false, buyerDetailsForCategories: ["Herbicides", "Insecticides", "Fungicides"] },
};
