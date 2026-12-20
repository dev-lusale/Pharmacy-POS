"use client";

import { useActionState, useState } from "react";
import { useFormStatus } from "react-dom";
import { updateBusinessAction } from "@/app/actions/settings";
import type { FormState } from "@/app/actions/auth";
import { Card, buttonClass, inputClass, labelClass } from "@/components/ui";

type Option = { key: string; label: string; description: string };

function Submit() {
  const { pending } = useFormStatus();
  return (
    <button type="submit" disabled={pending} className={buttonClass}>
      {pending ? "Saving…" : "Save settings"}
    </button>
  );
}

export function BusinessForm({
  initial,
  options,
  readOnly,
}: {
  initial: { name: string; phone: string; address: string; businessType: string; taxEnabled: boolean; taxRate: number };
  options: Option[];
  readOnly: boolean;
}) {
  const [state, action] = useActionState<FormState, FormData>(updateBusinessAction, undefined);
  const [type, setType] = useState(initial.businessType);
  const [tax, setTax] = useState(initial.taxEnabled);
  const selected = options.find((o) => o.key === type);

  return (
    <Card title="Business profile">
      <form action={action} className="grid gap-4 sm:grid-cols-2">
        <div>
          <label className={labelClass} htmlFor="name">Business name</label>
          <input id="name" name="name" defaultValue={initial.name} required disabled={readOnly} className={inputClass} />
        </div>
        <div>
          <label className={labelClass} htmlFor="phone">Phone</label>
          <input id="phone" name="phone" defaultValue={initial.phone} disabled={readOnly} className={inputClass} />
        </div>
        <div className="sm:col-span-2">
          <label className={labelClass} htmlFor="address">Address</label>
          <input id="address" name="address" defaultValue={initial.address} disabled={readOnly} className={inputClass} />
        </div>

        <div className="sm:col-span-2">
          <label className={labelClass} htmlFor="businessType">Business type</label>
          <select
            id="businessType"
            name="businessType"
            value={type}
            onChange={(e) => setType(e.target.value)}
            disabled={readOnly}
            className={inputClass}
          >
            {options.map((o) => (
              <option key={o.key} value={o.key}>{o.label}</option>
            ))}
          </select>
          <p className="mt-1.5 text-xs text-muted">{selected?.description}</p>
          <p className="mt-1.5 text-xs text-amber-700">
            Changing the type updates the product fields and sales rules from now on. Existing sales and stock history are not changed.
          </p>
        </div>

        <div className="sm:col-span-2 rounded-xl bg-slate-50 p-4">
          <label className="flex items-center gap-3 text-sm font-medium text-ink">
            <input
              type="checkbox"
              name="taxEnabled"
              checked={tax}
              onChange={(e) => setTax(e.target.checked)}
              disabled={readOnly}
              className="h-4 w-4"
            />
            Charge tax (VAT) on sales
          </label>
          <div className="mt-3 max-w-xs">
            <label className={labelClass} htmlFor="taxRate">Tax rate (%)</label>
            <input
              id="taxRate"
              name="taxRate"
              type="number"
              min="0"
              max="100"
              step="0.01"
              defaultValue={initial.taxRate}
              disabled={readOnly || !tax}
              className={inputClass}
            />
          </div>
        </div>

        {!readOnly && (
          <div className="sm:col-span-2 flex flex-wrap items-center gap-4">
            <Submit />
            {state?.error && <p role="alert" className="text-sm text-rose-700">{state.error}</p>}
            {state?.ok && <p role="status" className="text-sm text-emerald-700">Settings saved.</p>}
          </div>
        )}
        {readOnly && <p className="sm:col-span-2 text-sm text-muted">Only the owner can change these settings.</p>}
      </form>
    </Card>
  );
}
