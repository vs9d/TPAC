import { describe, it, expect } from "vitest";
import { parseDecisions, impactLabel } from "@/lib/office/decisions";
import { OFFICE_ROLES, OFFICE_BRAIN } from "@/lib/office/content";

describe("office decisions parser", () => {
  it("reads a role's «قراراتي» section line by line", () => {
    const text = `قراراتي:
- [ ] نعتمد كود خصم 10% لرجعة الجامعات؟ | التأثير: فلوس | الاقتراح: نبدأ بـ 7%
- [x] نرد على الزبون بتبديل المقاس | التأثير: زبون
* ننشر ريل التخرج الخميس
1. نوقف إعلان تيك توك | التأثير: ميزانية الإعلان
ناقصني:
بس هاد سطر عادي`;
    expect(parseDecisions(text)).toEqual([
      { body: "نعتمد كود خصم 10% لرجعة الجامعات؟", impact: "money", suggestion: "نبدأ بـ 7%" },
      { body: "نرد على الزبون بتبديل المقاس", impact: "customer", suggestion: null },
      { body: "ننشر ريل التخرج الخميس", impact: "other", suggestion: null },
      { body: "نوقف إعلان تيك توك", impact: "money", suggestion: null },
    ]);
  });
  it("skips empty items and caps a paste at 30", () => {
    expect(parseDecisions("- [ ]\n-   \n")).toEqual([]);
    expect(parseDecisions(Array.from({ length: 40 }, (_, i) => `- قرار ${i}`).join("\n"))).toHaveLength(30);
  });
  it("labels impacts in Arabic", () => {
    expect(impactLabel("money")).toBe("فلوس");
    expect(impactLabel("nope")).toBe("غيره");
  });
});

describe("office content", () => {
  it("has ten roles with unique ids, admin links and the shared rules", () => {
    expect(OFFICE_ROLES).toHaveLength(10);
    expect(new Set(OFFICE_ROLES.map((r) => r.id)).size).toBe(10);
    for (const r of OFFICE_ROLES) {
      expect(r.id).toMatch(/^[a-z-]{1,40}$/);
      expect(r.never.length).toBeGreaterThan(0);
      for (const [, href] of r.links) expect(href).toMatch(/^(\/ar\/admin|https:\/\/www\.instagram\.com\/)/);
      expect(r.md).toContain("ممنوع لحالك");
    }
    expect(OFFICE_BRAIN).toContain("قراراتي");
  });
});
