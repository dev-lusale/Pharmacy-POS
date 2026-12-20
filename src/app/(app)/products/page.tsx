import type { Metadata } from "next";
import { requireSection } from "@/lib/guard";
import { listProducts } from "@/lib/reports";
import { formatDate, formatMoney } from "@/lib/format";
import { getBusinessType, productDetails } from "@/lib/business";
import { ProductForm, type ProductFormConfig } from "@/components/products/product-form";
import { Badge, Card, Empty, PageHeader } from "@/components/ui";

export const metadata: Metadata = { title: "Products & Inventory" };

export default async function ProductsPage() {
  const session = await requireSection("products");
  const type = getBusinessType(session.businessType);
  const products = await listProducts(session.pharmacyId);
  const c = session.currency;
  const canEdit = session.role === "owner" || session.role === "pharmacist" || session.role === "inventory_manager";
  const tracksExpiry = type.batch.expiry !== "none";

  const config: ProductFormConfig = {
    label: type.label,
    categoryLabel: type.categoryLabel,
    categories: type.categories,
    fields: type.fields,
    expiry: type.batch.expiry,
    prescriptionClasses: type.prescriptionClasses,
  };

  return (
    <div className="space-y-6">
      <PageHeader
        title="Products & Inventory"
        description={
          tracksExpiry
            ? "Stock is tracked by batch. Sales use the batch that expires first."
            : "Stock is tracked by batch. Sales use the oldest batch first."
        }
      />

      <Card title={`Products (${products.length})`}>
        {products.length === 0 ? (
          <Empty>No products yet. Add your first one below.</Empty>
        ) : (
          <div className="-mx-5 overflow-x-auto">
            <table className="min-w-full text-sm">
              <thead>
                <tr className="border-b border-slate-100 text-left text-xs uppercase tracking-wide text-muted">
                  <th className="px-5 py-2.5 font-medium">Product</th>
                  <th className="px-3 py-2.5 font-medium">SKU</th>
                  <th className="px-3 py-2.5 font-medium">Price</th>
                  <th className="px-3 py-2.5 font-medium">In stock</th>
                  {tracksExpiry && <th className="px-3 py-2.5 font-medium">Next expiry</th>}
                  <th className="px-5 py-2.5 font-medium">Status</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {products.map((p) => {
                  const low = p.min_stock > 0 && p.sellable <= p.min_stock;
                  const details = productDetails(type, p);
                  return (
                    <tr key={p.id}>
                      <td className="px-5 py-3">
                        <p className="font-medium text-ink">{p.name}</p>
                        <p className="text-xs text-muted">
                          {p.category ?? "Uncategorised"}
                          {details ? ` · ${details}` : ""}
                        </p>
                      </td>
                      <td className="px-3 py-3 text-muted">{p.sku}</td>
                      <td className="px-3 py-3">{formatMoney(p.selling_price, c)}</td>
                      <td className="px-3 py-3">{p.sellable}</td>
                      {tracksExpiry && <td className="px-3 py-3">{formatDate(p.next_expiry)}</td>}
                      <td className="px-5 py-3">
                        {p.sellable === 0 ? (
                          <Badge tone="bad">Out of stock</Badge>
                        ) : low ? (
                          <Badge tone="warn">Low stock</Badge>
                        ) : (
                          <Badge tone="good">In stock</Badge>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </Card>

      {canEdit ? (
        <ProductForm config={config} />
      ) : (
        <Card>
          <p className="text-sm text-muted">Your role can view stock but cannot add products.</p>
        </Card>
      )}
    </div>
  );
}
