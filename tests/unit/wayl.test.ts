import { describe, it, expect } from "vitest";
import { createHmac } from "node:crypto";
import { buildLineItems, mapWaylStatus, nextPaymentReference, orderNumberFromReference, verifyWaylSignature } from "@/lib/wayl";

describe("Wayl webhook signature", () => {
  const secret = "a-long-random-webhook-secret";
  const body = '{"verb":"POST","event":"order.created","referenceId":"TP100123","total":25000}';
  const sign = (b: string, s = secret) => createHmac("sha256", s).update(b).digest("hex");

  it("accepts the HMAC-SHA256 of the exact raw body", () => {
    expect(verifyWaylSignature(body, sign(body), secret)).toBe(true);
    expect(verifyWaylSignature(body, sign(body).toUpperCase(), secret)).toBe(true);
  });
  it("rejects a re-serialised body, another secret, garbage and a missing header", () => {
    expect(verifyWaylSignature(JSON.stringify(JSON.parse(body), null, 1), sign(body), secret)).toBe(false);
    expect(verifyWaylSignature(body, sign(body, "another-secret-entirely"), secret)).toBe(false);
    expect(verifyWaylSignature(body, "not-hex!", secret)).toBe(false);
    expect(verifyWaylSignature(body, sign(body).slice(0, 10), secret)).toBe(false);
    expect(verifyWaylSignature(body, null, secret)).toBe(false);
    expect(verifyWaylSignature(body, sign(body, ""), "")).toBe(false);
  });
});

describe("Wayl statuses", () => {
  it("maps link statuses to payment results", () => {
    expect(mapWaylStatus("Complete")).toBe("paid");
    expect(mapWaylStatus("Delivered")).toBe("paid");
    expect(mapWaylStatus("Cancelled")).toBe("failed");
    expect(mapWaylStatus("Rejected")).toBe("failed");
    expect(mapWaylStatus("Returned")).toBe("refunded");
    for (const s of ["Created", "Pending", "Processing", "", null, "Whatever"]) expect(mapWaylStatus(s)).toBe("pending");
  });
});

describe("Wayl references", () => {
  it("numbers retries and maps them back to the order", () => {
    expect(nextPaymentReference("TP100123", null)).toBe("TP100123");
    expect(nextPaymentReference("TP100123", "TP100123")).toBe("TP100123-2");
    expect(nextPaymentReference("TP100123", "TP100123-2")).toBe("TP100123-3");
    expect(orderNumberFromReference("TP100123")).toBe("TP100123");
    expect(orderNumberFromReference("TP100123-7")).toBe("TP100123");
    expect(orderNumberFromReference("dummy-reference-id")).toBeNull();
    expect(orderNumberFromReference("TP100123; drop table")).toBeNull();
  });
});

describe("Wayl line items", () => {
  it("itemises items, delivery and discount so they add up to the total", () => {
    const lines = buildLineItems({ order_number: "TP100123", subtotal: 50000, delivery_fee: 5000, discount_total: 10000, total: 45000 }, "ar");
    expect(lines).toEqual([
      { label: "طلب TP100123", amount: 50000, type: "increase" },
      { label: "التوصيل", amount: 5000, type: "increase" },
      { label: "الخصم", amount: 10000, type: "decrease" },
    ]);
  });
  it("leaves out zero lines", () => {
    expect(buildLineItems({ order_number: "TP1001", subtotal: 30000, delivery_fee: 0, discount_total: 0, total: 30000 }, "en")).toEqual([
      { label: "Order TP1001", amount: 30000, type: "increase" },
    ]);
  });
  it("falls back to one line when the parts don't add up", () => {
    expect(buildLineItems({ order_number: "TP1001", subtotal: 30000, delivery_fee: 5000, discount_total: 0, total: 34000 }, "en")).toEqual([
      { label: "Order TP1001", amount: 34000, type: "increase" },
    ]);
  });
});
