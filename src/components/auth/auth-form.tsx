"use client";

import { useActionState } from "react";
import { useFormStatus } from "react-dom";
import Link from "next/link";
import { BUSINESS_TYPES } from "@/lib/business";
import type { FormState } from "@/app/actions/auth";
import { buttonClass, inputClass, labelClass } from "@/components/ui";

type Action = (state: FormState, formData: FormData) => Promise<FormState>;

function SubmitButton({ label }: { label: string }) {
  const { pending } = useFormStatus();
  return (
    <button type="submit" disabled={pending} className={`${buttonClass} w-full`}>
      {pending ? "Please wait…" : label}
    </button>
  );
}

export function AuthForm({
  action,
  mode,
}: {
  action: Action;
  mode: "login" | "register";
}) {
  const [state, formAction] = useActionState<FormState, FormData>(action, undefined);
  const isLogin = mode === "login";

  return (
    <div className="min-h-screen bg-teal-900 px-4 py-10 sm:flex sm:items-center sm:justify-center">
      <div className="mx-auto w-full max-w-md">
        <div className="mb-6 flex items-center gap-2.5 text-white">
          <span className="flex h-12 w-12 items-center justify-center rounded-xl bg-white p-1">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src="/brand/pharmly-logo.svg" alt="Pharmly logo" className="h-full w-full object-contain" />
          </span>
          <span className="text-xl font-semibold">Pharmly</span>
        </div>

        <div className="rounded-2xl bg-white p-6 shadow-xl sm:p-8">
          <h1 className="text-xl font-semibold text-ink">
            {isLogin ? "Sign in to your pharmacy" : "Register your pharmacy"}
          </h1>
          <p className="mt-1 text-sm text-muted">
            {isLogin
              ? "Use the email and password for your Pharmly account."
              : "Create the owner account. You can add staff afterwards."}
          </p>

          <form action={formAction} className="mt-6 space-y-4" noValidate>
            {!isLogin && (
              <>
                <div>
                  <label className={labelClass} htmlFor="pharmacyName">Pharmacy name</label>
                  <input id="pharmacyName" name="pharmacyName" required className={inputClass} placeholder="e.g. Lusaka Care Pharmacy" />
                </div>
                <div>
                  <label className={labelClass} htmlFor="businessType">Business type</label>
                  <select id="businessType" name="businessType" required defaultValue="pharmacy" className={inputClass}>
                    {BUSINESS_TYPES.map((t) => (
                      <option key={t.key} value={t.key}>{t.label}</option>
                    ))}
                  </select>
                  <p className="mt-1 text-xs text-muted">Sets the product fields and sales rules. An administrator can change it later in Settings.</p>
                </div>
                <div>
                  <label className={labelClass} htmlFor="ownerName">Your full name</label>
                  <input id="ownerName" name="ownerName" required className={inputClass} autoComplete="name" />
                </div>
              </>
            )}
            <div>
              <label className={labelClass} htmlFor="email">Email</label>
              <input id="email" name="email" type="email" required className={inputClass} autoComplete="email" />
            </div>
            <div>
              <label className={labelClass} htmlFor="password">Password</label>
              <input
                id="password"
                name="password"
                type="password"
                required
                className={inputClass}
                autoComplete={isLogin ? "current-password" : "new-password"}
              />
              {!isLogin && (
                <p className="mt-1.5 text-xs text-muted">At least 10 characters, with a letter and a number.</p>
              )}
            </div>

            {state?.error && (
              <p role="alert" className="rounded-xl bg-rose-50 px-3.5 py-2.5 text-sm text-rose-700">
                {state.error}
              </p>
            )}

            <SubmitButton label={isLogin ? "Sign in" : "Create pharmacy account"} />
          </form>

          <p className="mt-6 text-center text-sm text-muted">
            {isLogin ? (
              <>New pharmacy? <Link href="/setup" className="font-medium text-teal-800 underline">Register here</Link></>
            ) : (
              <>Already registered? <Link href="/login" className="font-medium text-teal-800 underline">Sign in</Link></>
            )}
          </p>
        </div>
      </div>
    </div>
  );
}
