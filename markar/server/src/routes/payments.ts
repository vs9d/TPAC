import { Router } from "express";
import { config } from "../config.js";
import { one } from "../db/pool.js";
import { notFound } from "../lib/errors.js";
import { confirmPayment } from "../services/payments/index.js";
import { sandboxGateway, sandboxSign, sandboxVerify } from "../services/payments/sandbox.js";
import { zaincashVerify } from "../services/payments/zaincash.js";

export const paymentsRouter = Router();

const returnTo = (p: { id: string; purpose: string; ref_id: string | null }) =>
  `${config.publicUrl}/pay/return?payment=${p.id}&purpose=${p.purpose}${p.ref_id ? `&ref=${encodeURIComponent(p.ref_id)}` : ""}`;

const esc = (s: string) => s.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]!));

// ---- Sandbox (test) gateway: hosted checkout page + signed callback ----
paymentsRouter.get("/sandbox/checkout/:id", async (req, res) => {
  if (!sandboxGateway.available()) throw notFound();
  const p = await one("SELECT * FROM payments WHERE id=$1 AND gateway='sandbox'", [String(req.params.id)]);
  if (!p) throw notFound();
  const sig = (s: string) => sandboxSign(p.id, s, p.amount);
  res.type("html").send(`<!doctype html><html lang="ar" dir="rtl"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>بوابة الدفع التجريبية</title><style>body{font-family:system-ui,sans-serif;background:#0B1020;color:#fff;display:grid;place-items:center;min-height:100vh;margin:0}
.c{background:#141B2E;border-radius:20px;padding:28px;width:min(360px,90vw);box-shadow:0 20px 60px #0008}.b{display:block;width:100%;border:0;border-radius:14px;padding:14px;font-size:16px;margin-top:12px;cursor:pointer;font-weight:700}
.ok{background:#12B5CB;color:#04121A}.no{background:#2A3350;color:#fff}.tag{background:#F5B700;color:#000;border-radius:8px;padding:2px 8px;font-size:12px}</style></head>
<body><div class="c"><span class="tag">بيئة اختبار — لا تُخصم أموال حقيقية</span><h2>مركار</h2><p>${esc(p.purpose)} • ${p.amount.toLocaleString("en")} د.ع</p>
<form method="post" action="/api/payments/sandbox/callback"><input type="hidden" name="payment_id" value="${p.id}"><input type="hidden" name="amount" value="${p.amount}">
<input type="hidden" name="status" value="success"><input type="hidden" name="signature" value="${sig("success")}"><button class="b ok">ادفع ${p.amount.toLocaleString("en")} د.ع</button></form>
<form method="post" action="/api/payments/sandbox/callback"><input type="hidden" name="payment_id" value="${p.id}"><input type="hidden" name="amount" value="${p.amount}">
<input type="hidden" name="status" value="failed"><input type="hidden" name="signature" value="${sig("failed")}"><button class="b no">رفض الدفع</button></form></div></body></html>`);
});

paymentsRouter.post("/sandbox/callback", async (req, res) => {
  if (!sandboxGateway.available()) throw notFound();
  const v = sandboxVerify(req.body);
  const p = await confirmPayment(v);
  if (req.is("application/json")) return res.json({ ok: true, status: p.status });
  res.redirect(303, returnTo(p));
});

// ---- ZainCash: customer is redirected back here with a signed token ----
paymentsRouter.get("/zaincash/return", async (req, res) => {
  const v = await zaincashVerify(String(req.query.token ?? ""));
  const p = await confirmPayment(v);
  res.redirect(303, returnTo(p));
});
