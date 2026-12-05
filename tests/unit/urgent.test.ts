import { describe, it, expect } from "vitest";
import { normalizeUrgent, isQuietHour, ageText, DEFAULT_URGENT, OPEN_STATUSES } from "@/lib/urgent";

describe("express-order reminders", () => {
  it("falls back to safe settings", () => {
    expect(normalizeUrgent(undefined)).toEqual(DEFAULT_URGENT);
    expect(normalizeUrgent({ every_minutes: 7 }).every_minutes).toBe(240);
    expect(normalizeUrgent({ enabled: false, every_minutes: 5, quiet_night: false })).toEqual({ enabled: false, every_minutes: 5, quiet_night: false });
  });
  it("is quiet from midnight to 8am Baghdad time only when asked", () => {
    const at = (h: number) => Date.UTC(2026, 11, 5, (h - 3 + 24) % 24, 30); // Baghdad = UTC+3
    const s = normalizeUrgent({});
    expect(isQuietHour(s, at(2))).toBe(true);
    expect(isQuietHour(s, at(7))).toBe(true);
    expect(isQuietHour(s, at(8))).toBe(false);
    expect(isQuietHour(s, at(23))).toBe(false);
    expect(isQuietHour({ ...s, quiet_night: false }, at(2))).toBe(false);
  });
  it("says how long an order has waited", () => {
    const now = Date.UTC(2026, 11, 5, 12);
    expect(ageText(new Date(now - 3 * 3600000).toISOString(), "en", now)).toMatch(/3 hr/);
    expect(ageText(new Date(now - 20 * 60000).toISOString(), "ar", now)).toMatch(/٢٠/);
  });
  it("stops once an order ships", () => {
    expect(OPEN_STATUSES).not.toContain("shipped");
    expect(OPEN_STATUSES).not.toContain("delivered");
    expect(OPEN_STATUSES).toContain("received");
  });
});
