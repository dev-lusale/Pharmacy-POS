"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useState } from "react";
import { Menu, X, LogOut } from "lucide-react";
import { SECTIONS, type SectionKey } from "@/lib/permissions";

type Props = {
  allowed: SectionKey[];
  pharmacyName: string;
  userName: string;
  roleLabel: string;
  logout: () => Promise<void>;
};

export function AppSidebar({ allowed, pharmacyName, userName, roleLabel, logout }: Props) {
  const pathname = usePathname();
  const [open, setOpen] = useState(false);
  const items = SECTIONS.filter((s) => allowed.includes(s.key));

  const nav = (
    <div className="flex h-full flex-col">
      <div className="flex items-center justify-between px-5 pb-6 pt-6">
        <div className="flex items-center gap-2.5">
          <span className="flex h-11 w-11 items-center justify-center rounded-xl bg-white p-1">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src="/brand/pharmly-logo.svg" alt="Pharmly logo" className="h-full w-full object-contain" />
          </span>
          <div className="leading-tight">
            <p className="text-base font-semibold text-white">Pharmly</p>
            <p className="max-w-[10rem] truncate text-xs text-white/60">{pharmacyName}</p>
          </div>
        </div>
        <button
          type="button"
          onClick={() => setOpen(false)}
          className="rounded-lg p-1.5 text-white/70 hover:bg-white/10 lg:hidden"
          aria-label="Close menu"
        >
          <X className="h-5 w-5" />
        </button>
      </div>

      <nav aria-label="Main" className="flex-1 space-y-1 overflow-y-auto px-3">
        {items.map((item) => {
          const active = pathname === item.href || pathname.startsWith(`${item.href}/`);
          return (
            <Link
              key={item.key}
              href={item.href}
              onClick={() => setOpen(false)}
              aria-current={active ? "page" : undefined}
              className={`flex items-center gap-3 rounded-xl px-3.5 py-2.5 text-sm font-medium transition ${
                active
                  ? "bg-lime-400 text-teal-900 shadow-sm"
                  : "text-white/75 hover:bg-white/10 hover:text-white"
              }`}
            >
              {item.label}
            </Link>
          );
        })}
      </nav>

      <div className="mt-4 border-t border-white/10 px-4 pb-5 pt-4">
        <div className="mb-3 px-1">
          <p className="truncate text-sm font-medium text-white">{userName}</p>
          <p className="text-xs text-white/60">{roleLabel}</p>
        </div>
        <form action={logout}>
          <button
            type="submit"
            className="flex w-full items-center gap-2 rounded-xl px-3 py-2 text-sm text-white/75 hover:bg-white/10 hover:text-white"
          >
            <LogOut className="h-4 w-4" />
            Log out
          </button>
        </form>
      </div>
    </div>
  );

  return (
    <>
      {/* Mobile top bar */}
      <header className="sticky top-0 z-30 flex items-center justify-between bg-teal-900 px-4 py-3 lg:hidden">
        <button
          type="button"
          onClick={() => setOpen(true)}
          className="rounded-lg p-2 text-white hover:bg-white/10"
          aria-label="Open menu"
        >
          <Menu className="h-5 w-5" />
        </button>
        <span className="flex items-center gap-2 font-semibold text-white"><span className="flex h-8 w-8 items-center justify-center rounded-lg bg-white p-0.5"><img src="/brand/pharmly-logo.svg" alt="" className="h-full w-full object-contain" /></span>Pharmly</span>
        <span className="w-9" aria-hidden />
      </header>

      {/* Desktop sidebar */}
      <aside className="fixed inset-y-0 left-0 z-20 hidden w-64 bg-teal-900 lg:block">{nav}</aside>

      {/* Mobile drawer */}
      {open && (
        <div className="fixed inset-0 z-40 lg:hidden">
          <button
            type="button"
            className="absolute inset-0 bg-black/40"
            onClick={() => setOpen(false)}
            aria-label="Close menu overlay"
          />
          <aside className="absolute inset-y-0 left-0 w-72 max-w-[85%] bg-teal-900 shadow-xl">{nav}</aside>
        </div>
      )}
    </>
  );
}
