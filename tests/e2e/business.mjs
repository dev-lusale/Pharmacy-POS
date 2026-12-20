// Multi-business checks against a running server (default http://localhost:3100).
// Each business is a separate tenant registered through /setup in its own browser context.
import { chromium } from "playwright-core";

const BASE = process.env.BASE_URL ?? "http://localhost:3100";
if (!process.env.DATABASE_URL) {
  console.error("Set DATABASE_URL to a test database. Never point this at production data.");
  process.exit(1);
}

const results = [];
const check = (name, ok, detail = "") => {
  results.push({ name, ok });
  console.log(`${ok ? "PASS" : "FAIL"}  ${name}${detail ? "  — " + detail : ""}`);
};

const browser = await chromium.launch({
  headless: true,
  executablePath: process.env.CHROME_PATH || undefined,
  args: ["--no-sandbox"],
});

async function newBusiness(type, label) {
  const ctx = await browser.newContext({ viewport: { width: 1366, height: 900 } });
  const page = await ctx.newPage();
  const stamp = Date.now() + Math.floor(Math.random() * 1000);
  await page.goto(`${BASE}/setup`);
  await page.fill("#pharmacyName", label);
  await page.fill("#ownerName", "Test Owner");
  await page.selectOption("#businessType", type);
  await page.fill("#email", `owner${stamp}@test.zm`);
  await page.fill("#password", "Secret123pass");
  await page.click("button[type=submit]");
  await page.waitForURL(/\/overview/, { timeout: 20000 });
  return { ctx, page };
}

async function seen(page, text, timeout = 8000) {
  return page.getByText(text).first().waitFor({ timeout }).then(() => true).catch(() => false);
}

async function addProduct(page, p) {
  await page.goto(`${BASE}/products`);
  await page.fill("input[name=name]", p.name);
  await page.fill("input[name=sku]", p.sku);
  if (p.category) await page.selectOption("#category", p.category);
  for (const [field, value] of Object.entries(p.fields ?? {})) {
    await page.fill(`input[name=${field}]`, value);
  }
  if (p.prescriptionClass) await page.selectOption("#prescriptionClass", p.prescriptionClass);
  await page.fill("input[name=sellingPrice]", String(p.price));
  await page.fill("input[name=batchNumber]", p.batchNumber ?? "B-1");
  await page.fill("input[name=batchQuantity]", String(p.qty ?? 10));
  if (p.expiry) await page.fill("input[name=expiryDate]", p.expiry);
  await page.click("button:has-text('Save product')");
}

async function sellOne(page, name, { buyer, prescription } = {}) {
  await page.goto(`${BASE}/pos`);
  await page.fill("input[aria-label='Search products']", name);
  await page.click(`button[aria-label='Add ${name}']`);
  if (buyer) await page.fill("#buyer", buyer);
  if (prescription) await page.check("input[type=checkbox]");
  await page.fill("input[aria-label='Amount paid']", "1000");
  await page.click("button:has-text('Complete sale')");
}

// --- Agro shop -------------------------------------------------------------
{
  const { ctx, page } = await newBusiness("agro", "Test Agro Supplies");
  const herb = `Herbicide ${Date.now()}`;
  check("agro products form shows packaging size and active ingredient",
    (await (async () => { await page.goto(`${BASE}/products`); return (await page.locator("input[name=packSize]").count()) === 1 && (await page.locator("input[name=activeIngredient]").count()) === 1; })()));

  // Expiry is required for agro batches
  await addProduct(page, { name: `Maize seed ${Date.now()}`, sku: `SEED-${Date.now()}`, category: "Seeds", price: 150, fields: { packSize: "10 kg bag" } });
  check("agro batch without expiry date is refused", await seen(page, "Enter the expiry date for this batch."));

  await addProduct(page, { name: herb, sku: `HERB-${Date.now()}`, category: "Herbicides", price: 320, expiry: "2027-12-31", fields: { packSize: "1 litre", activeIngredient: "Glyphosate 360 g/l" } });
  check("agro herbicide saved with packaging size", await seen(page, "Product saved."));

  await sellOne(page, herb);
  check("agro herbicide sale needs buyer name", await seen(page, "Enter the buyer's name"));

  await sellOne(page, herb, { buyer: "Chanda Mwape" });
  check("agro herbicide sale completes with buyer name", await seen(page, "Sale completed"));
  await ctx.close();
}

// --- Cosmetics shop ----------------------------------------------------------
{
  const { ctx, page } = await newBusiness("cosmetics", "Test Beauty Shop");
  const name = `Foundation ${Date.now()}`;
  await page.goto(`${BASE}/products`);
  check("cosmetics products list hides expiry column", (await page.getByRole("columnheader", { name: "Next expiry" }).count()) === 0);
  await addProduct(page, { name, sku: `FND-${Date.now()}`, category: "Makeup", price: 95, fields: { shade: "04 Warm Beige", packSize: "30 ml" } });
  check("cosmetics product saved without expiry", await seen(page, "Product saved."));

  await sellOne(page, name);
  check("cosmetics cart shows shade and size", await seen(page, "04 Warm Beige · 30 ml"));
  check("cosmetics sale completes without expiry or buyer", await seen(page, "Sale completed"));
  await ctx.close();
}

// --- Pharmacy prescription check ---------------------------------------------
{
  const { ctx, page } = await newBusiness("pharmacy", "Test Pharmacy RX");
  const rx = `Amoxicillin ${Date.now()}`;
  await addProduct(page, { name: rx, sku: `AMX-${Date.now()}`, category: "Antibiotics", price: 60, expiry: "2027-09-30", prescriptionClass: "prescription", fields: { strength: "500mg", dosageForm: "Capsule", packSize: "21 capsules" } });
  check("pharmacy prescription item saved", await seen(page, "Product saved."));

  await sellOne(page, rx);
  check("prescription sale needs pharmacist check", await seen(page, "Confirm that a pharmacist has checked"));

  await sellOne(page, rx, { prescription: true });
  check("prescription sale completes once checked", await seen(page, "Sale completed"));
  await ctx.close();
}

// --- Owner changes business type in Settings ---------------------------------
{
  const { ctx, page } = await newBusiness("pharmacy", "Test Switch Shop");
  await page.goto(`${BASE}/settings`);
  await page.selectOption("#businessType", "cosmetics");
  await page.click("button:has-text('Save settings')");
  await seen(page, "Settings saved.", 15000);
  await page.goto(`${BASE}/products`);
  check("changing business type in settings updates product fields", (await page.locator("input[name=shade]").count()) === 1);
  await ctx.close();
}

await browser.close();
const passed = results.filter((r) => r.ok).length;
console.log(`\n${passed}/${results.length} business checks passed`);
process.exit(passed === results.length ? 0 : 1);
