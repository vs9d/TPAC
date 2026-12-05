import { describe, it, expect } from "vitest";
import { bulkName, opaqueBounds } from "@/lib/bulk-designs";

describe("bulk design names", () => {
  it("turns a readable file name into a product name", () => {
    expect(bulkName("baghdad-nights.png", "هودي", 1)).toEqual({ ar: "هودي Baghdad Nights", en: "Baghdad Nights" });
    expect(bulkName("old_school_tiger.PNG", "Hoodie", 2)).toEqual({ ar: "Hoodie Old School Tiger", en: "Old School Tiger" });
  });
  it("keeps an Arabic file name as it is", () => {
    expect(bulkName("ليالي_بغداد.png", "هودي", 3)).toEqual({ ar: "ليالي بغداد", en: "" });
  });
  it("numbers camera, download and random names", () => {
    for (const f of ["IMG_2041.jpg", "Screenshot 2026-12-05.png", "8f3a9c0d12ab.webp", "1234.png", "WhatsApp Image 2026.jpeg", "pinterest-123.jpg"]) {
      expect(bulkName(f, "هودي", 7)).toEqual({ ar: "هودي 7", en: "" });
    }
  });
});

describe("opaqueBounds", () => {
  it("finds the box around the visible pixels", () => {
    const w = 10, h = 8, d = new Uint8ClampedArray(w * h * 4);
    for (const [x, y] of [[2, 3], [6, 5], [4, 1]]) d[(y * w + x) * 4 + 3] = 255;
    d[(7 * w + 9) * 4 + 3] = 5; // nearly invisible: ignored
    expect(opaqueBounds(d, w, h)).toEqual({ x: 2, y: 1, width: 5, height: 5 });
  });
  it("is null for an empty image", () => {
    expect(opaqueBounds(new Uint8ClampedArray(4 * 4 * 4), 4, 4)).toBeNull();
  });
});
