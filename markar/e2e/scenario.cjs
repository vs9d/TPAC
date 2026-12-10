// End-to-end scenario across the three Markar apps against a running server.
// Usage: BASE=http://localhost:4000 ADMIN_EMAIL=... ADMIN_PASSWORD=... node e2e/scenario.cjs
// The server must run with OTP_DEV_ECHO=true (development only) so the test can read the code.
const { chromium, devices } = require("playwright");
const BASE = process.env.BASE || "http://localhost:4000";
const OUT = process.env.OUT || require("path").join(__dirname, "shots");
require("fs").mkdirSync(OUT, { recursive: true });
const CUST_PHONE = process.env.CUST || "077012345" + String(Date.now()).slice(-2);
const CAP_PHONE = process.env.CAP || "078012345" + String(Date.now()).slice(-2);
const HOME = { latitude: 33.3152, longitude: 44.3661 };
const START = { latitude: 33.3300, longitude: 44.3900 };

const errors = [];
function watch(page, tag) {
  page.on("pageerror", (e) => errors.push(`[${tag}] pageerror ${e.message}`));
  page.on("console", (m) => { if (m.type() === "error" && !/tile|openstreetmap|403|favicon|ERR_TUNNEL/i.test(m.text())) errors.push(`[${tag}] console ${m.text()}`); });
  page.on("response", (r) => { if (r.url().includes("/api/") && r.status() >= 400) errors.push(`[${tag}] ${r.status()} ${r.request().method()} ${r.url().replace(BASE, "")}`); });
}
const step = (s) => console.log(`\n== ${s}`);
let n = 0;
const shot = (page, name) => page.screenshot({ path: `${OUT}/${String(++n).padStart(2, "0")}-${name}.png` });
const toasts = async (page) => (await page.locator(".toast").allInnerTexts().catch(() => [])).join(" | ");

async function otpLogin(page, phone, name) {
  // The customer app opens on its home page, so the customer starts from the sign-up page; the captain app opens on the form.
  if (!page.url().includes("/captain")) await page.goto(new URL("/signin?mode=register", page.url()).href);
  const phoneField = page.getByPlaceholder("07XX XXX XXXX");
  await phoneField.waitFor({ timeout: 15000 });
  await phoneField.fill(phone);
  const nameField = page.locator('input[autocomplete="name"]');
  if (name && await nameField.count()) await nameField.first().fill(name);
  await page.getByRole("button", { name: /إرسال الرمز|إنشاء الحساب|تسجيل الدخول/ }).click();
  const code = (await page.locator(".badge.warning span.ltr").first().innerText({ timeout: 10000 })).trim();
  console.log("dev OTP", code);
  await page.locator(".input.otp").fill(code);
}

(async () => {
  const browser = await chromium.launch();
  const phone = devices["Pixel 7"];
  const capCtx = await browser.newContext({ ...phone, locale: "ar-IQ", geolocation: START, permissions: ["geolocation"] });
  const cusCtx = await browser.newContext({ ...phone, locale: "ar-IQ", geolocation: HOME, permissions: ["geolocation"] });
  const admCtx = await browser.newContext({ viewport: { width: 1440, height: 900 }, locale: "ar-IQ" });
  const cap = await capCtx.newPage(); watch(cap, "captain");
  const cus = await cusCtx.newPage(); watch(cus, "customer");
  const adm = await admCtx.newPage(); watch(adm, "admin");
  try {
    step("captain signs up");
    await cap.goto(`${BASE}/captain`);
    await otpLogin(cap, CAP_PHONE, "كابتن الاختبار");
    await cap.getByText("أهلاً بك في فريق كباتن مركار").waitFor({ timeout: 15000 });
    await shot(cap, "captain-pending");

    step("admin logs in and activates captain");
    await adm.goto(`${BASE}/admin`);
    await adm.locator('input[type="email"]').fill(process.env.ADMIN_EMAIL || "admin@markar.iq");
    await adm.locator('input[type="password"]').fill(process.env.ADMIN_PASSWORD || "Markar-Admin-2026!");
    await adm.getByRole("button", { name: "دخول" }).click();
    await adm.waitForURL(/\/admin\/(dashboard)?$/, { timeout: 15000 }).catch(() => {});
    await adm.waitForTimeout(1500);
    await shot(adm, "admin-dashboard-before");
    await adm.goto(`${BASE}/admin/captains`);
    await adm.getByText(CAP_PHONE.slice(1)).or(adm.getByText("كابتن الاختبار")).first().click();
    await adm.getByRole("button", { name: "تفعيل", exact: true }).click();
    await adm.locator(".sheet textarea, .sheet input").last().fill("تم التحقق من المستندات يدوياً");
    await adm.getByRole("button", { name: "تأكيد" }).click();
    await adm.waitForTimeout(1000);
    await shot(adm, "admin-captain-activated");

    step("captain goes online");
    await cap.waitForTimeout(1500);
    if (await cap.getByText("أهلاً بك في فريق كباتن مركار").count()) await cap.reload();
    await cap.getByText("أنت غير متاح").waitFor({ timeout: 15000 });
    await cap.locator(".switch, [role=switch]").first().click();
    await cap.getByText("أنت متاح لاستقبال الطلبات").waitFor({ timeout: 15000 });
    await cap.waitForTimeout(1500);
    await shot(cap, "captain-online");
    console.log("captain toasts:", await toasts(cap));

    step("customer logs in and orders");
    await cus.goto(`${BASE}/`);
    await otpLogin(cus, CUST_PHONE, "زبون الاختبار");
    await cus.getByText("احجز الآن", { exact: true }).waitFor({ timeout: 15000 });
    await shot(cus, "customer-home");
    await cus.getByText("احجز الآن", { exact: true }).click();
    await cus.getByRole("button", { name: /إضافة سيارة/ }).first().click();
    const sheet = cus.locator(".sheet").last();
    await sheet.getByPlaceholder("تويوتا").fill("تويوتا");
    await sheet.getByPlaceholder("كامري").fill("كامري");
    const inputs = sheet.locator("input");
    console.log("vehicle inputs", await inputs.count());
    await sheet.getByRole("button", { name: "حفظ السيارة" }).click();
    await cus.waitForTimeout(800);
    console.log("customer toasts:", await toasts(cus));
    await shot(cus, "customer-car");
    await cus.getByRole("button", { name: "التالي" }).click();
    await cus.waitForTimeout(800);
    await shot(cus, "customer-service");
    await cus.getByText("غسيل خارجي", { exact: true }).click();
    await cus.getByRole("button", { name: "التالي" }).click();
    await cus.waitForTimeout(1200);
    await cus.getByRole("button", { name: "موقعي" }).click().catch(() => {});
    await cus.waitForTimeout(1000);
    await shot(cus, "customer-location");
    await cus.getByRole("button", { name: "تأكيد الموقع" }).click();
    await cus.waitForTimeout(1000);
    // "When" step (scheduled booking enabled): keep "Now" and continue.
    if (await cus.getByText("موعد لاحق").count()) {
      await shot(cus, "customer-when");
      await cus.getByRole("button", { name: "التالي" }).click();
      await cus.waitForTimeout(800);
    }
    await cus.getByText("نقداً عند الاستلام").click();
    await shot(cus, "customer-confirm");
    await cus.getByRole("button", { name: "تأكيد الطلب" }).click();
    await cus.waitForURL(/\/orders\/|\/track/, { timeout: 15000 });
    console.log("customer at", cus.url());
    await cus.waitForTimeout(1000);
    await shot(cus, "customer-searching");

    step("captain receives the offer and accepts");
    await cap.getByText("طلب جديد").waitFor({ timeout: 75000 });
    await shot(cap, "captain-offer");
    await cap.getByRole("button", { name: "قبول الطلب" }).click();
    await cap.getByRole("button", { name: "انطلقت إلى الزبون" }).waitFor({ timeout: 15000 });
    await shot(cap, "captain-accepted");

    step("captain drives with live GPS");
    await cap.getByRole("button", { name: "انطلقت إلى الزبون" }).click();
    await cap.getByRole("button", { name: "وصلت إلى الموقع" }).waitFor({ timeout: 10000 });
    const path = [[33.326, 44.383], [33.322, 44.377], [33.319, 44.371], [33.3165, 44.3675]];
    for (const [lat, lng] of path) {
      await capCtx.setGeolocation({ latitude: lat, longitude: lng });
      await cap.waitForTimeout(4500);
    }
    await shot(cus, "customer-tracking-live");
    const ordUrl = cus.url();
    const orderId = ordUrl.split("/").filter(Boolean).pop();
    await adm.goto(`${BASE}/admin/orders/${orderId}`);
    await adm.waitForTimeout(2500);
    await shot(adm, "admin-order-live");
    await adm.goto(`${BASE}/admin/map`);
    await adm.waitForTimeout(2500);
    await shot(adm, "admin-livemap");

    step("arrive, wash, complete");
    await capCtx.setGeolocation(HOME);
    await cap.waitForTimeout(1000);
    await cap.getByRole("button", { name: "وصلت إلى الموقع" }).click();
    await cap.getByRole("button", { name: "بدء الغسيل" }).click();
    await cap.getByRole("button", { name: "إنهاء الغسيل" }).click();
    await cap.getByRole("button", { name: "استلمت المبلغ — إنهاء" }).click();
    await cap.waitForTimeout(1500);
    console.log("captain toasts:", await toasts(cap));
    await shot(cap, "captain-done");

    step("customer rates");
    await cus.getByText("كيف كانت غسلتك؟").waitFor({ timeout: 15000 });
    await shot(cus, "customer-rate");
    await cus.getByRole("button", { name: "إرسال التقييم" }).click();
    await cus.waitForTimeout(1500);
    console.log("customer toasts:", await toasts(cus));
    await shot(cus, "customer-closed");

    step("captain wallet + admin dashboard/finance");
    await cap.goto(`${BASE}/captain/wallet`);
    await cap.waitForTimeout(1500);
    await shot(cap, "captain-wallet");
    await adm.goto(`${BASE}/admin/dashboard`);
    await adm.waitForTimeout(2000);
    await shot(adm, "admin-dashboard-after");
    await adm.goto(`${BASE}/admin/finance`);
    await adm.waitForTimeout(2000);
    await shot(adm, "admin-finance");
    console.log("\nE2E PASSED");
  } catch (e) {
    console.log("\nE2E FAILED:", e.message);
    for (const [p, t] of [[cap, "captain"], [cus, "customer"], [adm, "admin"]]) {
      await p.screenshot({ path: `${OUT}/fail-${t}.png` }).catch(() => {});
      console.log(`--- ${t} url ${p.url()} toasts: ${await toasts(p)}`);
    }
    process.exitCode = 1;
  } finally {
    console.log("\nerrors:\n" + (errors.join("\n") || "(none)"));
    await browser.close();
  }
})();
