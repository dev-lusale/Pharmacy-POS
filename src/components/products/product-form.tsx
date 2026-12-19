"use client";

import { useActionState, useEffect, useRef } from "react";
import { useFormStatus } from "react-dom";
import { createProductAction } from "@/app/actions/products";
import type { FormState } from "@/app/actions/auth";
import { Card, buttonClass, inputClass, labelClass } from "@/components/ui";

function Submit() {
  const { pending } = useFormStatus();
  return (
    <button type="submit" disabled={pending} className={buttonClass}>
      {pending ? "Saving…" : "Save medicine"}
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

export function ProductForm() {
  const [state, action] = useActionState<FormState, FormData>(createProductAction, undefined);
  const formRef = useRef<HTMLFormElement>(null);

  useEffect(() => {
    if (state?.ok) formRef.current?.reset();
  }, [state]);

  return (
    <Card title="Add a medicine">
      <form ref={formRef} action={action} className="grid gap-4 sm:grid-cols-2">
        <div className="sm:col-span-2 grid gap-4 sm:grid-cols-2">
          <Field label="Medicine name *" name="name" required placeholder="e.g. Paracetamol 500mg" />
          <Field label="SKU / product code *" name="sku" required placeholder="e.g. PARA-500" />
          <Field label="Generic name" name="genericName" />
          <Field label="Brand name" name="brandName" />
          <Field label="Category" name="category" placeholder="e.g. Analgesics" />
          <Field label="Manufacturer" name="manufacturer" />
          <Field label="Barcode" name="barcode" />
          <Field label="Dosage form" name="dosageForm" placeholder="Tablet, syrup, cream…" />
          <Field label="Strength" name="strength" placeholder="500mg" />
          <Field label="Pack size" name="packSize" placeholder="10 tablets" />
        </div>

        <div>
          <label className={labelClass} htmlFor="prescriptionClass">Prescription class</label>
          <select id="prescriptionClass" name="prescriptionClass" defaultValue="otc" className={inputClass}>
            <option value="otc">Over the counter</option>
            <option value="prescription">Prescription only</option>
            <option value="controlled">Controlled</option>
          </select>
        </div>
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
            <Field label="Expiry date" name="expiryDate" type="date" />
            <Field label="Manufactured on" name="manufacturedOn" type="date" />
            <Field label="Purchase price per unit (K)" name="purchasePrice" type="number" step="0.01" min="0" />
            <Field label="Supplier" name="supplier" />
          </div>
        </div>

        <div className="sm:col-span-2 flex flex-wrap items-center gap-4">
          <Submit />
          {state?.error && <p role="alert" className="text-sm text-rose-700">{state.error}</p>}
          {state?.ok && <p role="status" className="text-sm text-emerald-700">Medicine saved.</p>}
        </div>
      </form>
    </Card>
  );
}
