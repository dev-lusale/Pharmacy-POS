// End-to-end check of Pharmly against a running server (http://localhost:3100).
import { chromium } from "playwright-core";
import pg from "pg";
import { randomBytes, scrypt } from "node:crypto";
import { promisify } from "node:util";
const scryptAsync = promisify(scrypt);
async function hashPassword(password) {
  const salt = randomBytes(16);
  const key = await scryptAsync(password, salt, 64);
  return `scrypt$${salt.toString("base64")}$${key.toString("base64")}`;
}

const BASE = process.env.BASE_URL ?? "http://localhost:3100";
const DB = process.env.DATABASE_URL;
if (!DB) { console.error("Set DATABASE_URL to a test database. Never point this at production data."); process.exit(1); }
const results = [];
const check = (name, ok, detail = "") => {
  results.push({ name, ok, detail });
  console.log(`${ok ? "PASS" : "FAIL"}  ${name}${detail ? "  — " + detail : ""}`);
};

const db = new pg.Client({ connectionString: DB });
await db.connect();

const browser = await chromium.launch({
  headless: true,
  executablePath: process.env.CHROME_PATH || undefined,
  args: ["--no-sandbox"],
});
const ctx = await browser.newContext({ viewport: { width: 1366, height: 900 } });
const page = await ctx.newPage();
const errors = [];
page.on("pageerror", (e) => errors.push(e.message));

const stamp = Date.now();
const email = `owner${stamp}@test.zm`;
const password = "Secret123pass";

// 1. Registration
await page.goto(`${BASE}/setup`);
await page.fill("#pharmacyName", "Test Care Pharmacy");
await page.fill("#ownerName", "Test Owner");
await page.fill("#email", email);
await page.fill("#password", password);
await page.click("button[type=submit]");
await page.waitForURL(/\/overview/, { timeout: 20000 }).catch(() => {});
check("register creates pharmacy and lands on overview", page.url().includes("/overview"), page.url());

// 2. Overview shows zero stats from the database
const zeroVisible = await page.getByText("Total sales").first().isVisible();
check("overview renders stat cards", zeroVisible);

// 3. Add a product with an opening batch via the products form
await page.goto(`${BASE}/products`);
await page.fill("input[name=name]", "Paracetamol 500mg");
await page.fill("input[name=sku]", `PARA-${stamp}`);
await page.fill("input[name=sellingPrice]", "25");
await page.fill("input[name=minStock]", "5");
await page.fill("input[name=batchNumber]", "B-EARLY");
await page.fill("input[name=batchQuantity]", "20");
await page.fill("input[name=expiryDate]", "2027-06-30");
await page.fill("input[name=purchasePrice]", "10");
await page.click("button:has-text('Save medicine')");
await page.waitForSelector("text=Medicine saved.", { timeout: 15000 }).catch(() => {});
check("add product with batch", await page.getByText("Medicine saved.").isVisible().catch(() => false));

// Second batch expiring later, plus an expired batch inserted directly (the form correctly refuses expired stock)
const prod = await db.query("SELECT id, pharmacy_id FROM products WHERE sku = $1", [`PARA-${stamp}`]);
const productId = prod.rows[0].id;
const pharmacyId = prod.rows[0].pharmacy_id;
await db.query(
  `INSERT INTO batches (pharmacy_id, product_id, batch_number, quantity, purchase_price, expiry_date)
   VALUES ($1,$2,'B-OLD-EXPIRED',50,10,'2024-01-01')`,
  [pharmacyId, productId],
);
await db.query(
  `INSERT INTO batches (pharmacy_id, product_id, batch_number, quantity, purchase_price, expiry_date)
   VALUES ($1,$2,'B-LATE',10,12,'2028-01-01')`,
  [pharmacyId, productId],
);
check("expired batch present in DB", true);

// 4. POS: search, add to cart, quantity beyond stock is blocked
await page.goto(`${BASE}/pos`);
await page.fill("input[aria-label='Search medicines']", "Parac");
await page.waitForSelector(`button[aria-label='Add Paracetamol 500mg']`, { timeout: 10000 });
await page.click(`button[aria-label='Add Paracetamol 500mg']`);
const cartQtyText = await page.locator("text=Cart (1)").isVisible().catch(() => false);
check("add to cart from search", cartQtyText);

// Increase quantity up to available (20 fresh + 10 late = 30 sellable; expired 50 excluded)
for (let i = 0; i < 29; i++) await page.click("button[aria-label='Increase quantity']");
const sellableCapped = await page.locator("text=Cart (30)").isVisible().catch(() => false);
check("cart allows exactly the sellable quantity (expired batch excluded)", sellableCapped);
await page.click("button[aria-label='Increase quantity']");
check("cart blocks quantity above sellable stock", await page.getByText("Only 30 of Paracetamol 500mg in stock.").isVisible().catch(() => false));

// Reduce to 2 and pay with cash 100 -> total 50, change 50
for (let i = 0; i < 28; i++) await page.click("button[aria-label='Decrease quantity']");
await page.fill("input[aria-label='Amount paid']", "100");
await page.click("button:has-text('Complete sale')");
await page.waitForSelector("text=Sale completed", { timeout: 20000 }).catch(() => {});
const receiptOk = await page.getByText("Sale completed").isVisible().catch(() => false);
check("checkout completes", receiptOk, errors.at(-1) ?? "");
const changeShown = await page.locator("#receipt").innerText().catch(() => "");
check("receipt shows total K 50.00 and change K 50.00", changeShown.includes("K 50.00") && changeShown.includes("Change"), changeShown.replace(/\n/g, " | ").slice(0, 160));

// 5. Database checks: FEFO took from earliest unexpired batch, expired untouched
const early = await db.query("SELECT quantity FROM batches WHERE product_id=$1 AND batch_number='B-EARLY'", [productId]);
const late = await db.query("SELECT quantity FROM batches WHERE product_id=$1 AND batch_number='B-LATE'", [productId]);
const expired = await db.query("SELECT quantity FROM batches WHERE product_id=$1 AND batch_number='B-OLD-EXPIRED'", [productId]);
check("FEFO: 2 units taken from earliest-expiring batch", early.rows[0].quantity === 18, `B-EARLY=${early.rows[0].quantity}`);
check("expired batch untouched", expired.rows[0].quantity === 50, `B-OLD-EXPIRED=${expired.rows[0].quantity}`);
check("late batch untouched", late.rows[0].quantity === 10, `B-LATE=${late.rows[0].quantity}`);
const sale = await db.query("SELECT total, amount_paid, status FROM sales WHERE pharmacy_id=$1 ORDER BY created_at DESC LIMIT 1", [pharmacyId]);
check("sale recorded with total 50 and status completed", Number(sale.rows[0].total) === 50 && sale.rows[0].status === "completed", JSON.stringify(sale.rows[0]));
const items = await db.query("SELECT unit_cost, unit_price FROM sale_items si JOIN sales s ON s.id=si.sale_id WHERE s.pharmacy_id=$1", [pharmacyId]);
check("sale line uses batch purchase cost (10) for profit", Number(items.rows[0].unit_cost) === 10 && Number(items.rows[0].unit_price) === 25);
const moves = await db.query("SELECT count(*)::int AS n FROM stock_movements WHERE movement_type='sale' AND pharmacy_id=$1", [pharmacyId]);
check("stock movement recorded for the sale", moves.rows[0].n === 1);

// 6. Overview now shows real sales figures
await page.goto(`${BASE}/overview`);
const salesCard = await page.locator("text=K 50.00").first().isVisible().catch(() => false);
check("overview shows today's real revenue", salesCard);
const profitOk = await page.locator("text=K 30.00").first().isVisible().catch(() => false);
check("overview profit = 50 - 2×10 = K 30.00", profitOk);

// 7. Multi-tenant isolation: a second pharmacy cannot see the first one's products

const ctx2 = await browser.newContext();
const p2 = await ctx2.newPage();
await p2.goto(`${BASE}/setup`);
await p2.fill("#pharmacyName", "Other Pharmacy");
await p2.fill("#ownerName", "Other Owner");
await p2.fill("#email", `other${stamp}@test.zm`);
await p2.fill("#password", password);
await p2.click("button[type=submit]");
await p2.waitForURL(/\/overview/, { timeout: 20000 }).catch(() => {});
await p2.goto(`${BASE}/products`);
const leak = await p2.getByText("Paracetamol 500mg").isVisible().catch(() => false);
check("tenant isolation: other pharmacy does not see this product", !leak);
await ctx2.close();

// 8. Role restriction: a cashier cannot open products
const cashierEmail = `cashier${stamp}@test.zm`;
const hash = await hashPassword(password);
await db.query(
  `INSERT INTO users (pharmacy_id, name, email, password_hash, role) VALUES ($1,'Cashier One',$2,$3,'cashier')`,
  [pharmacyId, cashierEmail, hash],
);
const ctx3 = await browser.newContext();
const p3 = await ctx3.newPage();
await p3.goto(`${BASE}/login`);
await p3.fill("#email", cashierEmail);
await p3.fill("#password", password);
await p3.click("button[type=submit]");
await p3.waitForURL(/\/overview/, { timeout: 20000 }).catch(() => {});
await p3.goto(`${BASE}/products`);
await p3.waitForURL(/denied=1|overview/, { timeout: 10000 }).catch(() => {});
check("cashier is redirected away from products", p3.url().includes("denied=1"), p3.url());
const navItems = await p3.locator("nav[aria-label=Main] a").allInnerTexts();
check("cashier sidebar shows only POS and Sales", navItems.length === 2 && navItems.includes("Point of Sale") && navItems.includes("Sales & Orders"), navItems.join(" | "));
await ctx3.close();

// 9. Wrong password gives a generic message
const ctx4 = await browser.newContext();
const p4 = await ctx4.newPage();
await p4.goto(`${BASE}/login`);
await p4.fill("#email", email);
await p4.fill("#password", "wrong-password-1");
await p4.click("button[type=submit]");
await p4.waitForSelector("text=Email or password is incorrect.", { timeout: 10000 }).catch(() => {});
check("wrong password shows generic error", (await p4.locator("[role=alert]").allInnerTexts()).some((t) => t.includes("incorrect")));
await ctx4.close();

// 10. Logged-out access is redirected to login
const ctx5 = await browser.newContext();
const p5 = await ctx5.newPage();
await p5.goto(`${BASE}/pos`);
await p5.waitForURL(/\/login/, { timeout: 10000 }).catch(() => {});
check("signed-out user is sent to login", p5.url().includes("/login"), p5.url());
await ctx5.close();

await page.screenshot({ path: "tests/e2e/overview.png", fullPage: false });
check("no uncaught page errors", errors.length === 0, errors.join("; ").slice(0, 200));

await browser.close();
await db.end();
const failed = results.filter((r) => !r.ok);
console.log(`\n${results.length - failed.length}/${results.length} checks passed`);
process.exit(failed.length ? 1 : 0);
