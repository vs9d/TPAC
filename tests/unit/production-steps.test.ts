import { describe, it, expect } from "vitest";
import { PRODUCTION_STEPS, reachedStep, nextStep } from "@/lib/production-steps";

describe("production steps", () => {
  it("lists the seven steps the team follows, packaging before ready for delivery", () => {
    expect(PRODUCTION_STEPS.map((s) => s.status)).toEqual(["received", "preparing", "printing", "quality_check", "packaging", "ready_to_ship", "delivered"]);
  });
  it("places in-between statuses on the step they've reached", () => {
    expect(PRODUCTION_STEPS[reachedStep("confirmed")]!.status).toBe("received");
    expect(PRODUCTION_STEPS[reachedStep("shipped")]!.status).toBe("ready_to_ship");
    expect(PRODUCTION_STEPS[reachedStep("packaging")]!.status).toBe("packaging");
  });
  it("moves one step at a time", () => {
    expect(nextStep("received")!.status).toBe("preparing");
    expect(nextStep("confirmed")!.status).toBe("preparing");
    expect(nextStep("quality_check")!.status).toBe("packaging");
    expect(nextStep("shipped")!.status).toBe("delivered");
  });
  it("skips packaging until the database has it, and stops at the end", () => {
    expect(nextStep("quality_check", false)!.status).toBe("ready_to_ship");
    expect(nextStep("delivered")).toBeNull();
    expect(nextStep("cancelled")).toBeNull();
  });
});
