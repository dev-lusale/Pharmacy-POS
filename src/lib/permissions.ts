import type { Role } from "@/lib/auth";

export const SECTIONS = [
  { key: "overview", label: "Overview", href: "/overview" },
  { key: "pos", label: "Point of Sale", href: "/pos" },
  { key: "products", label: "Products & Inventory", href: "/products" },
  { key: "sales", label: "Sales & Orders", href: "/sales" },
  { key: "customers", label: "Customers", href: "/customers" },
  { key: "suppliers", label: "Suppliers", href: "/suppliers" },
  { key: "reports", label: "Reports & Analytics", href: "/reports" },
  { key: "staff", label: "Staff & Permissions", href: "/staff" },
  { key: "subscriptions", label: "Subscriptions", href: "/subscriptions" },
  { key: "settings", label: "Settings", href: "/settings" },
] as const;

export type SectionKey = (typeof SECTIONS)[number]["key"];

/**
 * Which sections each role can open. Enforced on the server (every page calls `requireSection`),
 * so hiding a link in the sidebar is never the only protection.
 */
const ROLE_SECTIONS: Record<Role, readonly SectionKey[]> = {
  owner: SECTIONS.map((s) => s.key),
  pharmacist: ["overview", "pos", "products", "sales", "customers"],
  cashier: ["pos", "sales"],
  inventory_manager: ["overview", "products", "suppliers"],
};

export function canAccess(role: Role, section: SectionKey): boolean {
  return ROLE_SECTIONS[role].includes(section);
}

export function allowedSections(role: Role) {
  return SECTIONS.filter((s) => canAccess(role, s.key));
}

export const ROLE_LABELS: Record<Role, string> = {
  owner: "Pharmacy Owner",
  pharmacist: "Pharmacist",
  cashier: "Cashier",
  inventory_manager: "Inventory Manager",
};
