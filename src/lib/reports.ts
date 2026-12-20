import "server-only";
import { query, queryOne } from "@/lib/db";

// Every query takes pharmacyId and filters on it. "Today" and "this month" use the pharmacy's
// local calendar (Africa/Lusaka), so a sale at 23:30 still counts for the right day.
const TZ = "Africa/Lusaka";
const TODAY = `(now() AT TIME ZONE '${TZ}')::date`;

export async function getOverview(pharmacyId: string) {
  const [totals, stock, expiry, today, month, monthly, topSellers, recent] = await Promise.all([
    queryOne<{ total_sales: string; total_profit: string; total_orders: number; total_customers: number }>(
      `SELECT
         COALESCE((SELECT SUM(total) FROM sales WHERE pharmacy_id = $1 AND status = 'completed'), 0) AS total_sales,
         COALESCE((
           SELECT SUM(si.line_total - si.unit_cost * si.quantity)
             FROM sale_items si JOIN sales s ON s.id = si.sale_id
            WHERE si.pharmacy_id = $1 AND s.status = 'completed'), 0) AS total_profit,
         (SELECT COUNT(*)::int FROM sales WHERE pharmacy_id = $1 AND status = 'completed') AS total_orders,
         (SELECT COUNT(*)::int FROM customers WHERE pharmacy_id = $1) AS total_customers`,
      [pharmacyId],
    ),
    queryOne<{ total_products: number; low_stock: number; out_of_stock: number }>(
      `SELECT
         COUNT(*)::int AS total_products,
         COUNT(*) FILTER (WHERE sellable <= p.min_stock AND p.min_stock > 0)::int AS low_stock,
         COUNT(*) FILTER (WHERE sellable = 0)::int AS out_of_stock
       FROM products p
       LEFT JOIN LATERAL (
         SELECT COALESCE(SUM(b.quantity) FILTER (WHERE b.quantity > 0 AND (b.expiry_date IS NULL OR b.expiry_date >= ${TODAY})), 0) AS sellable
           FROM batches b WHERE b.product_id = p.id
       ) s ON true
       WHERE p.pharmacy_id = $1 AND p.active = true`,
      [pharmacyId],
    ),
    queryOne<{ expired: number; within_30: number; within_60: number; within_90: number }>(
      `SELECT
         COUNT(*) FILTER (WHERE expiry_date < ${TODAY})::int AS expired,
         COUNT(*) FILTER (WHERE expiry_date >= ${TODAY} AND expiry_date < ${TODAY} + 30)::int AS within_30,
         COUNT(*) FILTER (WHERE expiry_date >= ${TODAY} + 30 AND expiry_date < ${TODAY} + 60)::int AS within_60,
         COUNT(*) FILTER (WHERE expiry_date >= ${TODAY} + 60 AND expiry_date < ${TODAY} + 90)::int AS within_90
       FROM batches
       WHERE pharmacy_id = $1 AND quantity > 0
         AND expiry_date < ${TODAY} + 90`,
      [pharmacyId],
    ),
    queryOne<{ revenue: string; count: number }>(
      `SELECT COALESCE(SUM(total), 0) AS revenue, COUNT(*)::int AS count
         FROM sales
        WHERE pharmacy_id = $1 AND status = 'completed'
          AND (created_at AT TIME ZONE '${TZ}')::date = ${TODAY}`,
      [pharmacyId],
    ),
    queryOne<{ revenue: string; count: number }>(
      `SELECT COALESCE(SUM(total), 0) AS revenue, COUNT(*)::int AS count
         FROM sales
        WHERE pharmacy_id = $1 AND status = 'completed'
          AND date_trunc('month', created_at AT TIME ZONE '${TZ}') = date_trunc('month', ${TODAY}::timestamp)`,
      [pharmacyId],
    ),
    query<{ month: string; revenue: string }>(
      `WITH months AS (
         SELECT generate_series(
           date_trunc('month', ${TODAY}::timestamp) - interval '11 months',
           date_trunc('month', ${TODAY}::timestamp),
           interval '1 month') AS m)
       SELECT to_char(m.m, 'Mon YY') AS month,
              COALESCE(SUM(s.total), 0) AS revenue
         FROM months m
         LEFT JOIN sales s
           ON s.pharmacy_id = $1 AND s.status = 'completed'
          AND date_trunc('month', s.created_at AT TIME ZONE '${TZ}') = m.m
        GROUP BY m.m
        ORDER BY m.m`,
      [pharmacyId],
    ),
    query<{ product_name: string; units: number; revenue: string }>(
      `SELECT si.product_name, SUM(si.quantity)::int AS units, SUM(si.line_total) AS revenue
         FROM sale_items si JOIN sales s ON s.id = si.sale_id
        WHERE si.pharmacy_id = $1 AND s.status = 'completed'
        GROUP BY si.product_name
        ORDER BY units DESC, si.product_name
        LIMIT 5`,
      [pharmacyId],
    ),
    query<{ id: string; reference: string; total: string; status: string; created_at: string; cashier: string | null }>(
      `SELECT s.id, s.reference, s.total, s.status, s.created_at, u.name AS cashier
         FROM sales s LEFT JOIN users u ON u.id = s.cashier_id
        WHERE s.pharmacy_id = $1
        ORDER BY s.created_at DESC
        LIMIT 6`,
      [pharmacyId],
    ),
  ]);

  return {
    totals: totals ?? { total_sales: "0", total_profit: "0", total_orders: 0, total_customers: 0 },
    stock: stock ?? { total_products: 0, low_stock: 0, out_of_stock: 0 },
    expiry: expiry ?? { expired: 0, within_30: 0, within_60: 0, within_90: 0 },
    today: today ?? { revenue: "0", count: 0 },
    month: month ?? { revenue: "0", count: 0 },
    monthly,
    topSellers,
    recent,
  };
}

export async function listProducts(pharmacyId: string) {
  return query<{
    id: string;
    name: string;
    sku: string;
    category: string | null;
    selling_price: string;
    min_stock: number;
    prescription_class: string;
    generic_name: string | null;
    manufacturer: string | null;
    dosage_form: string | null;
    strength: string | null;
    pack_size: string | null;
    attributes: Record<string, string>;
    sellable: number;
    next_expiry: string | null;
  }>(
    `SELECT p.id, p.name, p.sku, p.category, p.selling_price, p.min_stock, p.prescription_class,
            p.generic_name, p.manufacturer, p.dosage_form, p.strength, p.pack_size, p.attributes,
            COALESCE(SUM(b.quantity) FILTER (WHERE b.quantity > 0 AND (b.expiry_date IS NULL OR b.expiry_date >= ${TODAY})), 0)::int AS sellable,
            MIN(b.expiry_date) FILTER (WHERE b.quantity > 0 AND b.expiry_date >= ${TODAY})::text AS next_expiry
       FROM products p
       LEFT JOIN batches b ON b.product_id = p.id
      WHERE p.pharmacy_id = $1 AND p.active = true
      GROUP BY p.id
      ORDER BY p.name`,
    [pharmacyId],
  );
}

export async function listSales(pharmacyId: string) {
  return query<{
    id: string;
    reference: string;
    total: string;
    amount_paid: string;
    status: string;
    created_at: string;
    cashier: string | null;
    methods: string | null;
    items: number;
  }>(
    `SELECT s.id, s.reference, s.total, s.amount_paid, s.status, s.created_at,
            u.name AS cashier,
            (SELECT string_agg(DISTINCT method, ', ') FROM payments p WHERE p.sale_id = s.id) AS methods,
            (SELECT COALESCE(SUM(quantity), 0)::int FROM sale_items si WHERE si.sale_id = s.id) AS items
       FROM sales s
       LEFT JOIN users u ON u.id = s.cashier_id
      WHERE s.pharmacy_id = $1
      ORDER BY s.created_at DESC
      LIMIT 200`,
    [pharmacyId],
  );
}
