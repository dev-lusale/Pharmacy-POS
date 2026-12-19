// Zambian Kwacha (ZMW) formatting. Amounts are stored as numeric in the database and
// formatted here for display only.
export function formatMoney(amount: number | string, currency = "ZMW"): string {
  const value = typeof amount === "string" ? Number(amount) : amount;
  const safe = Number.isFinite(value) ? value : 0;
  const symbol = currency === "ZMW" ? "K" : currency;
  return `${symbol} ${safe.toLocaleString("en-ZM", {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  })}`;
}

export function formatDate(value: Date | string | null): string {
  if (!value) return "—";
  const date = typeof value === "string" ? new Date(value) : value;
  return date.toLocaleDateString("en-ZA", {
    day: "2-digit",
    month: "short",
    year: "numeric",
    timeZone: "Africa/Lusaka",
  });
}

export function formatDateTime(value: Date | string | null): string {
  if (!value) return "—";
  const date = typeof value === "string" ? new Date(value) : value;
  return date.toLocaleString("en-ZA", {
    day: "2-digit",
    month: "short",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
    timeZone: "Africa/Lusaka",
  });
}

/** Zambian mobile numbers: 09x / 07x (10 digits) or +260 / 260 prefix. Returns normalised +260 form or null. */
export function normalizeZambianPhone(input: string): string | null {
  const digits = input.replace(/[\s()-]/g, "");
  const local = digits.match(/^0([79]\d{8})$/);
  if (local) return `+260${local[1]}`;
  const intl = digits.match(/^\+?260([79]\d{8})$/);
  if (intl) return `+260${intl[1]}`;
  return null;
}
