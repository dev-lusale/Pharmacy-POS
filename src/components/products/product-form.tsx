"use client";

import { useActionState, useEffect, useRef } from "react";
import { useFormStatus } from "react-dom";
import { createProductAction } from "@/app/actions/products";
import type { FormState } from "@/app/actions/auth";
import type { FieldDef } from "@/lib/business/types";
import { Card, buttonClass, inputClass, labelClass } from "@/components/ui";

/** Serialisable product-form settings, built on the server from the business type. */
export type ProductFormConfig = {
  label: string;
  categoryLabel: string;
  categories: string[];
  fields: FieldDef[];
  expiry: "required" | "optional" | "none";
  prescriptionClasses?: { value: string; label: string }[];
};

function Submit() {
  const { pending } = useFormStatus();
  return (
    <button type="submit" disabled={pending} className={buttonClass}>
      {pending ? "Saving…" : "Save product"}
    </button>
  );
}

function Field({ label, name, type = "text", required, placeholder, step, min }: {
  label: string;
  name: string;
  type?: string;
  required?: boolean;
  placeholder?: string;
  step?: string;
  min?: string;
}) {
  return (
    <div>
      <label className={labelClass} htmlFor={name}>{label}</label>
      <input id={name} name={name} type={type} required={required} placeholder={placeholder} step={step} min={min} className={inputClass} />
    </div>
  );
}

export function ProductForm({ config }: { config: ProductFormConfig }) {
  const [state, action] = useActionState<FormState, FormData>(createProductAction, undefined);
  const formRef = useRef<HTMLFormElement>(null);

  useEffect(() => {
    if (state?.ok) formRef.current?.reset();
  }, [state]);

  const expiryRequired = config.expiry === "required";

  return (
    <Card title={`Add a product · ${config.label}`}>
      <form ref={formRef} action={action} className="grid gap-4 sm:grid-cols-2">
        <div className="sm:col-span-2 grid gap-4 sm:grid-cols-2">
          <Field label="Product name *" name="name" required placeholder="e.g. Paracetamol 500mg" />
          <Field label="SKU / product code *" name="sku" required placeholder="e.g. SKU-0001" />
          <Field label="Brand name" name="brandName" />
          <Field label="Barcode" name="barcode" />
          <div>
            <label className={labelClass} htmlFor="category">{config.categoryLabel}</label>
            <select id="category" name="category" defaultValue="" className={inputClass}>
              <option value="">Choose…</option>
              {config.categories.map((c) => (
                <option key={c} value={c}>{c}</option>
              ))}
            </select>
          </div>
          {config.fields.map((f) => (
            <Field
              key={f.key}
              label={`${f.label}${f.required ? " *" : ""}`}
              name={f.key}
              required={f.required}
              placeholder={f.placeholder}
            />
          ))}
        </div>

        {config.prescriptionClasses && (
          <div>
            <label className={labelClass} htmlFor="prescriptionClass">Prescription class</label>
            <select id="prescriptionClass" name="prescriptionClass" defaultValue="otc" className={inputClass}>
              {config.prescriptionClasses.map((c) => (
                <option key={c.value} value={c.value}>{c.label}</option>
              ))}
            </select>
          </div>
        )}
        <Field label="Selling price (K) *" name="sellingPrice" type="number" step="0.01" min="0" required />
        <Field label="Minimum stock level" name="minStock" type="number" min="0" placeholder="0" />
        <div className="sm:col-span-2">
          <label className={labelClass} htmlFor="description">Description</label>
          <textarea id="description" name="description" rows={2} className={inputClass} />
        </div>

        <div className="sm:col-span-2 rounded-xl bg-slate-50 p-4">
          <p className="mb-3 text-sm font-semibold text-ink">Opening batch (needed before you can sell)</p>
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label="Batch number" name="batchNumber" placeholder="e.g. B2026-041" />
            <Field label="Quantity received" name="batchQuantity" type="number" min="1" />
            <Field label={expiryRequired ? "Expiry date *" : "Expiry date"} name="expiryDate" type="date" />
            <Field label="Manufactured on" name="manufacturedOn" type="date" />
            <Field label="Purchase price per unit (K)" name="purchasePrice" type="number" step="0.01" min="0" />
            <Field label="Supplier" name="supplier" />
          </div>
        </div>

        <div className="sm:col-span-2 flex flex-wrap items-center gap-4">
          <Submit />
          {state?.error && <p role="alert" className="text-sm text-rose-700">{state.error}</p>}
          {state?.ok && <p role="status" className="text-sm text-emerald-700">Product saved.</p>}
        </div>
      </form>
    </Card>
  );
}
