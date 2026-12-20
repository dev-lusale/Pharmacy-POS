"use client";

import { useEffect, useMemo, useRef, useState, useTransition } from "react";
import { Minus, Plus, Printer, Search, ShoppingCart, Trash2, CheckCircle2 } from "lucide-react";
import { checkoutAction, searchProductsAction, type CheckoutResult, type SearchResult } from "@/app/actions/pos";
import { Card, buttonClass, buttonGhostClass, inputClass } from "@/components/ui";
import { formatMoney } from "@/lib/format";

/** Serialisable business settings the terminal needs. Built on the server from the business type. */
export type PosBusinessConfig = {
  label: string;
  prescriptionCheck: boolean;
  buyerCategories: string[];
};

type Product = SearchResult;

type CartLine = { product: Product; quantity: number };

type PaymentRow = { id: number; method: "cash" | "mobile_money" | "card" | "bank_transfer"; amount: string; reference: string };

const METHODS: { value: PaymentRow["method"]; label: string }[] = [
  { value: "cash", label: "Cash" },
  { value: "mobile_money", label: "Mobile money (MTN / Airtel)" },
  { value: "card", label: "Card" },
  { value: "bank_transfer", label: "Bank transfer" },
];

const toNgwee = (value: number) => Math.round(value * 100);

type ReceiptState = Extract<CheckoutResult, { ok: true }> & {
  lines: CartLine[];
  discount: number;
  taxAmount: number;
  subtotal: number;
  at: string;
  buyerName?: string;
};

export function PosTerminal({
  currency,
  taxEnabled,
  taxRate,
  cashier,
  pharmacyName,
  business,
}: {
  currency: string;
  taxEnabled: boolean;
  taxRate: number;
  cashier: string;
  pharmacyName: string;
  business: PosBusinessConfig;
}) {
  const [term, setTerm] = useState("");
  const [results, setResults] = useState<Product[]>([]);
  const [searching, startSearch] = useTransition();
  const [cart, setCart] = useState<CartLine[]>([]);
  const [discount, setDiscount] = useState("0");
  const [payments, setPayments] = useState<PaymentRow[]>([{ id: 1, method: "cash", amount: "", reference: "" }]);
  const [buyerName, setBuyerName] = useState("");
  const [prescriptionChecked, setPrescriptionChecked] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [receipt, setReceipt] = useState<ReceiptState | null>(null);
  const [paying, startPayment] = useTransition();
  const searchRef = useRef<HTMLInputElement>(null);
  const nextId = useRef(2);

  const cartNeedsPrescription = cart.some((l) => l.product.prescription_class !== "otc");
  const cartNeedsBuyer = cart.some((l) => l.product.needsBuyer);

  // Search as the cashier types. Also matches a scanned barcode, which arrives as typed input.
  useEffect(() => {
    const q = term.trim();
    if (!q) {
      setResults([]);
      return;
    }
    const handle = setTimeout(() => {
      startSearch(async () => {
        const rows = await searchProductsAction(q);
        setResults(rows);
      });
    }, 180);
    return () => clearTimeout(handle);
  }, [term]);

  const subtotalNgwee = useMemo(
    () => cart.reduce((sum, l) => sum + toNgwee(Number(l.product.selling_price)) * l.quantity, 0),
    [cart],
  );
  const discountNgwee = Math.min(toNgwee(Number(discount) || 0), subtotalNgwee);
  const taxNgwee = taxEnabled ? Math.round(((subtotalNgwee - discountNgwee) * taxRate) / 100) : 0;
  const totalNgwee = subtotalNgwee - discountNgwee + taxNgwee;
  const paidNgwee = payments.reduce((sum, p) => sum + toNgwee(Number(p.amount) || 0), 0);
  const changeNgwee = Math.max(0, paidNgwee - totalNgwee);
  const remainingNgwee = Math.max(0, totalNgwee - paidNgwee);
  const hasCash = payments.some((p) => p.method === "cash");

  const money = (ngwee: number) => formatMoney(ngwee / 100, currency);

  function addToCart(product: Product) {
    setError(null);
    setCart((current) => {
      const existing = current.find((l) => l.product.id === product.id);
      const nextQty = (existing?.quantity ?? 0) + 1;
      if (nextQty > product.available) {
        setError(`Only ${product.available} of ${product.name} in stock.`);
        return current;
      }
      if (existing) {
        return current.map((l) => (l.product.id === product.id ? { ...l, quantity: nextQty } : l));
      }
      return [...current, { product, quantity: 1 }];
    });
    setTerm("");
    setResults([]);
    searchRef.current?.focus();
  }

  function changeQty(productId: string, delta: number) {
    setError(null);
    setCart((current) =>
      current
        .map((l) => {
          if (l.product.id !== productId) return l;
          const next = l.quantity + delta;
          if (next > l.product.available) {
            setError(`Only ${l.product.available} of ${l.product.name} in stock.`);
            return l;
          }
          return { ...l, quantity: next };
        })
        .filter((l) => l.quantity > 0),
    );
  }

  function updatePayment(id: number, patch: Partial<PaymentRow>) {
    setPayments((rows) => rows.map((r) => (r.id === id ? { ...r, ...patch } : r)));
  }

  function addPayment() {
    setPayments((rows) => [
      ...rows,
      { id: nextId.current++, method: "mobile_money", amount: "", reference: "" },
    ]);
  }

  function removePayment(id: number) {
    setPayments((rows) => (rows.length > 1 ? rows.filter((r) => r.id !== id) : rows));
  }

  function checkout() {
    setError(null);
    if (cart.length === 0) return setError("Add at least one item to the cart.");
    if (cartNeedsPrescription && !prescriptionChecked) {
      return setError("Confirm that a pharmacist has checked the prescription before selling.");
    }
    if (cartNeedsBuyer && !buyerName.trim()) {
      return setError(`Enter the buyer's name, which ${business.label.toLowerCase()} records need for restricted items.`);
    }
    if (paidNgwee < totalNgwee) {
      return setError(`Payments are short by ${money(remainingNgwee)}.`);
    }
    const snapshot = { lines: cart, discount: discountNgwee / 100, taxAmount: taxNgwee / 100, subtotal: subtotalNgwee / 100 };
    const buyer = buyerName.trim() || undefined;

    startPayment(async () => {
      const result = await checkoutAction({
        items: cart.map((l) => ({ productId: l.product.id, quantity: l.quantity })),
        payments: payments
          .filter((p) => Number(p.amount) > 0)
          .map((p) => ({
            method: p.method,
            amount: Number(p.amount),
            reference: p.reference.trim() || undefined,
          })),
        discount: discountNgwee / 100,
        buyerName: buyer,
        prescriptionChecked: cartNeedsPrescription ? prescriptionChecked : undefined,
      });

      if (!result.ok) {
        setError(result.error);
        return;
      }
      setReceipt({
        ...result,
        ...snapshot,
        buyerName: buyer,
        at: new Date().toLocaleString("en-ZA", { timeZone: "Africa/Lusaka" }),
      });
      setCart([]);
      setDiscount("0");
      setBuyerName("");
      setPrescriptionChecked(false);
      setPayments([{ id: nextId.current++, method: "cash", amount: "", reference: "" }]);
    });
  }

  if (receipt) {
    return (
      <Card className="mx-auto max-w-xl">
        <div className="flex items-center gap-3 text-emerald-700">
          <CheckCircle2 className="h-6 w-6" />
          <h2 className="text-lg font-semibold">Sale completed</h2>
        </div>
        <div id="receipt" className="mt-6 rounded-xl border border-dashed border-slate-300 p-5 text-sm">
          <p className="text-center text-base font-semibold">{pharmacyName}</p>
          <p className="text-center text-xs text-muted">{receipt.at} · Cashier: {cashier}</p>
          <p className="mt-2 text-center font-mono text-xs">{receipt.reference}</p>
          {receipt.buyerName && <p className="mt-2 text-center text-xs">Buyer: {receipt.buyerName}</p>}
          <ul className="mt-4 space-y-1.5">
            {receipt.lines.map((l) => (
              <li key={`${l.product.id}-${l.product.name}`} className="flex justify-between gap-3">
                <span>
                  {l.quantity} × {l.product.name}
                  {l.product.details && <span className="block text-xs text-muted">{l.product.details}</span>}
                </span>
                <span>{formatMoney((toNgwee(Number(l.product.selling_price)) * l.quantity) / 100, currency)}</span>
              </li>
            ))}
          </ul>
          <div className="mt-4 space-y-1 border-t border-slate-200 pt-3">
            <Row label="Subtotal" value={formatMoney(receipt.subtotal, currency)} />
            {receipt.discount > 0 && <Row label="Discount" value={`- ${formatMoney(receipt.discount, currency)}`} />}
            {receipt.taxAmount > 0 && <Row label={`Tax (${taxRate}%)`} value={formatMoney(receipt.taxAmount, currency)} />}
            <Row label="Total" value={formatMoney(receipt.total, currency)} bold />
            {receipt.change > 0 && <Row label="Change" value={formatMoney(receipt.change, currency)} />}
          </div>
          <p className="mt-4 text-center text-xs text-muted">Thank you for choosing {pharmacyName}.</p>
        </div>
        <div className="no-print mt-6 flex flex-col gap-3 sm:flex-row">
          <button type="button" onClick={() => window.print()} className={buttonGhostClass}>
            <Printer className="h-4 w-4" /> Print receipt
          </button>
          <button type="button" onClick={() => setReceipt(null)} className={buttonClass}>
            New sale
          </button>
        </div>
      </Card>
    );
  }

  return (
    <div className="grid gap-6 xl:grid-cols-5">
      {/* Product search */}
      <Card className="xl:col-span-3" title={`Find items · ${business.label}`}>
        <div className="relative">
          <Search className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-muted" />
          <input
            ref={searchRef}
            value={term}
            onChange={(e) => setTerm(e.target.value)}
            onKeyDown={(e) => {
              // Barcode scanners send Enter after the code. Add the first match straight away.
              if (e.key === "Enter" && results.length > 0) {
                e.preventDefault();
                addToCart(results[0]);
              }
            }}
            placeholder="Name, SKU or scan barcode"
            className={`${inputClass} pl-10`}
            aria-label="Search products"
            autoFocus
          />
        </div>

        <div className="mt-4 min-h-[12rem]">
          {searching && <p className="text-sm text-muted">Searching…</p>}
          {!term.trim() && <p className="text-sm text-muted">Type to search. Press Enter to add the first match.</p>}
          {term.trim() && !searching && results.length === 0 && (
            <p className="text-sm text-muted">No sellable item matches “{term.trim()}”.</p>
          )}
          <ul className="divide-y divide-slate-100">
            {results.map((p) => (
              <li key={p.id} className="flex items-center justify-between gap-3 py-3">
                <div className="min-w-0">
                  <p className="truncate font-medium text-ink">{p.name}</p>
                  {p.details && <p className="truncate text-xs text-muted">{p.details}</p>}
                  <p className="text-xs text-muted">
                    SKU {p.sku}
                    {p.barcode ? ` · ${p.barcode}` : ""} · {p.available} in stock
                    {p.prescription_class !== "otc" && " · Prescription"}
                  </p>
                </div>
                <div className="flex items-center gap-3">
                  <span className="whitespace-nowrap text-sm font-semibold">{formatMoney(p.selling_price, currency)}</span>
                  <button type="button" onClick={() => addToCart(p)} className={buttonGhostClass} aria-label={`Add ${p.name}`}>
                    <Plus className="h-4 w-4" />
                  </button>
                </div>
              </li>
            ))}
          </ul>
        </div>
      </Card>

      {/* Cart and payment */}
      <div className="space-y-6 xl:col-span-2">
        <Card title={`Cart (${cart.reduce((n, l) => n + l.quantity, 0)})`}>
          {cart.length === 0 ? (
            <div className="flex flex-col items-center gap-2 py-8 text-center text-sm text-muted">
              <ShoppingCart className="h-8 w-8" />
              Your cart is empty.
            </div>
          ) : (
            <ul className="divide-y divide-slate-100">
              {cart.map((l) => (
                <li key={l.product.id} className="flex items-center gap-3 py-3">
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-sm font-medium">{l.product.name}</p>
                    {l.product.details && <p className="truncate text-xs text-muted">{l.product.details}</p>}
                    <p className="text-xs text-muted">{formatMoney(l.product.selling_price, currency)} each</p>
                  </div>
                  <div className="flex items-center gap-1.5">
                    <button type="button" onClick={() => changeQty(l.product.id, -1)} className={`${buttonGhostClass} !p-2`} aria-label="Decrease quantity">
                      <Minus className="h-3.5 w-3.5" />
                    </button>
                    <span className="w-8 text-center text-sm font-semibold">{l.quantity}</span>
                    <button type="button" onClick={() => changeQty(l.product.id, 1)} className={`${buttonGhostClass} !p-2`} aria-label="Increase quantity">
                      <Plus className="h-3.5 w-3.5" />
                    </button>
                  </div>
                  <span className="w-24 text-right text-sm font-semibold">
                    {money(toNgwee(Number(l.product.selling_price)) * l.quantity)}
                  </span>
                  <button
                    type="button"
                    onClick={() => setCart((c) => c.filter((x) => x.product.id !== l.product.id))}
                    className="rounded-lg p-1.5 text-muted hover:bg-rose-50 hover:text-rose-600"
                    aria-label={`Remove ${l.product.name}`}
                  >
                    <Trash2 className="h-4 w-4" />
                  </button>
                </li>
              ))}
            </ul>
          )}

          <div className="mt-4 space-y-2 border-t border-slate-100 pt-4 text-sm">
            <Row label="Subtotal" value={money(subtotalNgwee)} />
            <div className="flex items-center justify-between gap-3">
              <label htmlFor="discount" className="text-muted">Discount ({currency})</label>
              <input
                id="discount"
                type="number"
                min="0"
                step="0.01"
                value={discount}
                onChange={(e) => setDiscount(e.target.value)}
                className={`${inputClass} !w-28 text-right`}
              />
            </div>
            {taxEnabled && <Row label={`Tax (${taxRate}%)`} value={money(taxNgwee)} />}
            <Row label="Total" value={money(totalNgwee)} bold />
          </div>

          {(cartNeedsBuyer || business.buyerCategories.length > 0) && cartNeedsBuyer && (
            <div className="mt-4 border-t border-slate-100 pt-4">
              <label htmlFor="buyer" className="mb-1.5 block text-sm font-medium text-ink">Buyer's name (required)</label>
              <input
                id="buyer"
                type="text"
                value={buyerName}
                onChange={(e) => setBuyerName(e.target.value)}
                className={inputClass}
                placeholder="Full name of the buyer"
              />
            </div>
          )}

          {business.prescriptionCheck && cartNeedsPrescription && (
            <label className="mt-4 flex items-start gap-3 rounded-xl bg-amber-50 p-3 text-sm text-amber-900">
              <input
                type="checkbox"
                checked={prescriptionChecked}
                onChange={(e) => setPrescriptionChecked(e.target.checked)}
                className="mt-0.5 h-4 w-4"
              />
              <span>A pharmacist has checked the prescription for the prescription items in this cart.</span>
            </label>
          )}
        </Card>

        <Card title="Payment">
          <div className="space-y-3">
            {payments.map((p) => (
              <div key={p.id} className="grid grid-cols-[1fr_auto] gap-2 sm:grid-cols-[1fr_7rem_auto]">
                <select
                  value={p.method}
                  onChange={(e) => updatePayment(p.id, { method: e.target.value as PaymentRow["method"] })}
                  className={inputClass}
                  aria-label="Payment method"
                >
                  {METHODS.map((m) => (
                    <option key={m.value} value={m.value}>{m.label}</option>
                  ))}
                </select>
                <input
                  type="number"
                  min="0"
                  step="0.01"
                  placeholder="Amount"
                  value={p.amount}
                  onChange={(e) => updatePayment(p.id, { amount: e.target.value })}
                  className={inputClass}
                  aria-label="Amount paid"
                />
                {p.method !== "cash" && (
                  <input
                    type="text"
                    placeholder="Reference (optional)"
                    value={p.reference}
                    onChange={(e) => updatePayment(p.id, { reference: e.target.value })}
                    className={`${inputClass} col-span-2 sm:col-span-3`}
                    aria-label="Payment reference"
                  />
                )}
                {payments.length > 1 && (
                  <button type="button" onClick={() => removePayment(p.id)} className="text-xs text-rose-600 hover:underline sm:col-start-3">
                    Remove
                  </button>
                )}
              </div>
            ))}
          </div>
          <button type="button" onClick={addPayment} className="mt-3 text-sm font-medium text-teal-800 hover:underline">
            + Split payment
          </button>

          <div className="mt-4 space-y-1.5 border-t border-slate-100 pt-4 text-sm">
            <Row label="Paid" value={money(paidNgwee)} />
            {remainingNgwee > 0 ? (
              <Row label="Still due" value={money(remainingNgwee)} />
            ) : (
              hasCash && <Row label="Change" value={money(changeNgwee)} />
            )}
          </div>

          {error && (
            <p role="alert" className="mt-4 rounded-xl bg-rose-50 px-3.5 py-2.5 text-sm text-rose-700">
              {error}
            </p>
          )}

          <button
            type="button"
            onClick={checkout}
            disabled={paying || cart.length === 0}
            className={`${buttonClass} mt-5 w-full`}
          >
            {paying ? "Processing sale…" : `Complete sale · ${money(totalNgwee)}`}
          </button>
          <p className="mt-3 text-center text-xs text-muted">
            The sale and stock changes are saved together, or not at all.
          </p>
        </Card>
      </div>
    </div>
  );
}

function Row({ label, value, bold }: { label: string; value: string; bold?: boolean }) {
  return (
    <div className={`flex items-center justify-between gap-3 ${bold ? "text-base font-semibold text-ink" : "text-muted"}`}>
      <span>{label}</span>
      <span className={bold ? "" : "text-ink"}>{value}</span>
    </div>
  );
}
