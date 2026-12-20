import "server-only";
import { randomBytes, scrypt as scryptCb, timingSafeEqual, createHash } from "node:crypto";
import { promisify } from "node:util";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { query, queryOne } from "@/lib/db";

const scrypt = promisify(scryptCb) as (
  password: string,
  salt: Buffer,
  keylen: number,
) => Promise<Buffer>;

export const SESSION_COOKIE = "pharmly_session";
const SESSION_DAYS = 7;

export type Role = "owner" | "pharmacist" | "cashier" | "inventory_manager";

export type Session = {
  userId: string;
  pharmacyId: string;
  name: string;
  email: string;
  role: Role;
  pharmacyName: string;
  currency: string;
  businessType: string;
};

/* ---------- Passwords (scrypt, salted, constant-time compare) ---------- */

export async function hashPassword(password: string): Promise<string> {
  const salt = randomBytes(16);
  const key = await scrypt(password, salt, 64);
  return `scrypt$${salt.toString("base64")}$${key.toString("base64")}`;
}

export async function verifyPassword(password: string, stored: string): Promise<boolean> {
  const [scheme, saltB64, keyB64] = stored.split("$");
  if (scheme !== "scrypt" || !saltB64 || !keyB64) return false;
  const expected = Buffer.from(keyB64, "base64");
  const actual = await scrypt(password, Buffer.from(saltB64, "base64"), expected.length);
  return timingSafeEqual(actual, expected);
}

/* ---------- Sessions ---------- */

function hashToken(token: string): string {
  return createHash("sha256").update(token).digest("hex");
}

export async function createSession(userId: string): Promise<void> {
  const token = randomBytes(32).toString("base64url");
  const expiresAt = new Date(Date.now() + SESSION_DAYS * 24 * 60 * 60 * 1000);
  await query(
    `INSERT INTO sessions (user_id, token_hash, expires_at) VALUES ($1, $2, $3)`,
    [userId, hashToken(token), expiresAt],
  );
  const store = await cookies();
  store.set(SESSION_COOKIE, token, {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "lax",
    path: "/",
    expires: expiresAt,
  });
}

export async function destroySession(): Promise<void> {
  const store = await cookies();
  const token = store.get(SESSION_COOKIE)?.value;
  if (token) {
    await query(`DELETE FROM sessions WHERE token_hash = $1`, [hashToken(token)]);
  }
  store.delete(SESSION_COOKIE);
}

/** Returns the signed-in user and their pharmacy, or null. Expired or inactive accounts return null. */
export async function getSession(): Promise<Session | null> {
  const store = await cookies();
  const token = store.get(SESSION_COOKIE)?.value;
  if (!token) return null;

  const row = await queryOne<{
    user_id: string;
    pharmacy_id: string;
    name: string;
    email: string;
    role: Role;
    pharmacy_name: string;
    currency: string;
    business_type: string;
  }>(
    `SELECT u.id AS user_id, u.pharmacy_id, u.name, u.email, u.role,
            p.name AS pharmacy_name, p.currency, p.business_type
       FROM sessions s
       JOIN users u ON u.id = s.user_id
       JOIN pharmacies p ON p.id = u.pharmacy_id
      WHERE s.token_hash = $1
        AND s.expires_at > now()
        AND u.active = true
        AND p.active = true`,
    [hashToken(token)],
  );
  if (!row) return null;

  return {
    userId: row.user_id,
    pharmacyId: row.pharmacy_id,
    name: row.name,
    email: row.email,
    role: row.role,
    pharmacyName: row.pharmacy_name,
    currency: row.currency,
    businessType: row.business_type,
  };
}

/** Use at the top of every protected page or action. Redirects to login when signed out. */
export async function requireSession(): Promise<Session> {
  const session = await getSession();
  if (!session) redirect("/login");
  return session;
}
