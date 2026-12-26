import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import { config } from "../src/config.js";
import { Api, newPhone, one, startServer, type Ctx } from "./helpers.js";

let ctx: Ctx;
beforeAll(async () => { ctx = await startServer(); });
afterAll(async () => { await ctx.close(); });

const saved = { provider: config.smsProvider, otpiq: { ...config.otpiq }, reviewPhone: config.reviewPhone, reviewCode: config.reviewCode };
afterEach(() => {
  config.smsProvider = saved.provider; Object.assign(config.otpiq, saved.otpiq);
  config.reviewPhone = saved.reviewPhone; config.reviewCode = saved.reviewCode;
  vi.restoreAllMocks();
});

/** Intercepts calls to OTPIQ only; everything else (the test server) goes through. */
function mockOtpiq(status: number, body: unknown) {
  const real = globalThis.fetch;
  const calls: { headers: Record<string, string>; body: any }[] = [];
  vi.spyOn(globalThis, "fetch").mockImplementation(async (input: any, init?: any) => {
    const url = typeof input === "string" ? input : input.url;
    if (!url.startsWith("https://api.otpiq.com/")) return real(input, init);
    calls.push({ headers: init.headers, body: JSON.parse(init.body) });
    return new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json" } });
  });
  return calls;
}

describe("OTPIQ login codes", () => {
  it("sends a verification message with the code and never shows it on screen", async () => {
    config.smsProvider = "otpiq"; config.otpiq.apiKey = "sk_test_x"; config.otpiq.provider = "whatsapp-sms"; config.otpiq.senderId = "";
    const calls = mockOtpiq(200, { message: "SMS task created successfully", smsId: "sms-1", remainingCredit: 5000, cost: 50 });
    const api = new Api(ctx.base);
    const phone = newPhone();
    const r = await api.post("/auth/otp/request", { phone, audience: "customer" });
    expect(r.status).toBe(200);
    expect(r.body.devCode).toBeUndefined();
    expect(calls).toHaveLength(1);
    expect(calls[0].headers.authorization).toBe("Bearer sk_test_x");
    expect(calls[0].body).toMatchObject({ phoneNumber: `964${phone.slice(1)}`, smsType: "verification", provider: "whatsapp-sms" });
    expect(calls[0].body.verificationCode).toMatch(/^\d{6}$/);
    expect(calls[0].body.senderId).toBeUndefined();
    // The code that was sent is the one that signs in.
    const v = await api.post("/auth/otp/verify", { phone, audience: "customer", code: calls[0].body.verificationCode, name: "زبون" });
    expect(v.status).toBe(200);
    expect(v.body.accessToken ?? v.body.token ?? v.body.access).toBeTruthy();
  });

  it("reports a provider failure clearly and does not count the code against the customer", async () => {
    config.smsProvider = "otpiq"; config.otpiq.apiKey = "sk_test_x";
    mockOtpiq(400, { error: "Insufficient credit, please add more credit", yourCredit: 0, requiredCredit: 50, canCover: false });
    const api = new Api(ctx.base);
    const phone = newPhone();
    const r = await api.post("/auth/otp/request", { phone, audience: "customer" });
    expect(r.status).toBe(502);
    expect(r.body.error?.code ?? r.body.code).toBe("otp_send_failed");
    const left = await one<{ n: number }>("SELECT count(*)::int AS n FROM otp_codes WHERE phone=$1", [`+964${phone.slice(1)}`]);
    expect(left!.n).toBe(0);
  });

  it("lets the review account sign in with its fixed code without sending anything", async () => {
    config.smsProvider = "otpiq"; config.otpiq.apiKey = "sk_test_x";
    const phone = newPhone();
    config.reviewPhone = phone; config.reviewCode = "246810";
    const calls = mockOtpiq(200, { smsId: "x" });
    const api = new Api(ctx.base);
    const r = await api.post("/auth/otp/request", { phone, audience: "customer" });
    expect(r.status).toBe(200);
    expect(r.body.devCode).toBeUndefined();
    expect(calls).toHaveLength(0);
    const v = await api.post("/auth/otp/verify", { phone, audience: "customer", code: "246810", name: "Apple Review" });
    expect(v.status).toBe(200);
  });

  it("skips free-text notices when no Sender ID is registered", async () => {
    const { sendSms } = await import("../src/services/sms.js");
    config.smsProvider = "otpiq"; config.otpiq.apiKey = "sk_test_x"; config.otpiq.senderId = "";
    const calls = mockOtpiq(200, {});
    await sendSms("+9647701234567", "hello");
    expect(calls).toHaveLength(0);
    config.otpiq.senderId = "MRCAR";
    await sendSms("+9647701234567", "hello");
    expect(calls[0].body).toMatchObject({ smsType: "custom", customMessage: "hello", senderId: "MRCAR", phoneNumber: "9647701234567" });
  });
});
