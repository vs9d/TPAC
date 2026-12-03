import { describe, expect, it } from "vitest";
import { activeSeason, seasonGreeting, DEFAULT_SEASON } from "@/lib/season";

const at = (iso: string) => new Date(iso);

describe("Christmas theme", () => {
  it("is on by default for this season and switches itself off after the last day (Baghdad time)", () => {
    expect(activeSeason(undefined, at("2026-12-03T10:00:00Z"))).not.toBeNull();
    expect(activeSeason({}, at("2027-01-07T20:00:00Z"))).not.toBeNull(); // 23:00 in Baghdad, still the 7th
    expect(activeSeason({}, at("2027-01-07T21:30:00Z"))).toBeNull(); // 00:30 on the 8th in Baghdad
  });
  it("stays off when the admin turns it off, and has no end when the date is empty", () => {
    expect(activeSeason({ christmas: false }, at("2026-12-20T10:00:00Z"))).toBeNull();
    expect(activeSeason({ until: "" }, at("2030-06-01T10:00:00Z"))).not.toBeNull();
  });
  it("keeps the admin's choices", () => {
    expect(activeSeason({ snow: false, banner_ar: "x" }, at("2026-12-10T10:00:00Z"))).toMatchObject({ ...DEFAULT_SEASON, snow: false, banner_ar: "x" });
  });
  it("counts down to Christmas, then greets, then wishes a happy new year", () => {
    expect(seasonGreeting(at("2026-12-03T10:00:00Z"), true)).toBe("باقي 22 يوم على الكريسمس 🎅");
    expect(seasonGreeting(at("2026-12-24T10:00:00Z"), true)).toBe("باجر الكريسمس 🎅");
    expect(seasonGreeting(at("2026-12-25T10:00:00Z"), true)).toBe("عيد ميلاد مجيد 🎄");
    expect(seasonGreeting(at("2027-01-02T10:00:00Z"), true)).toBe("سنة 2027 حلوة عليك ✨");
    expect(seasonGreeting(at("2026-12-03T10:00:00Z"), false)).toBe("22 days to Christmas 🎅");
  });
});
