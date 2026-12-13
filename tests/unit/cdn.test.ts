import { afterEach, describe, expect, it, vi } from "vitest";

const S = "https://abc.supabase.co";
async function load(cdnHost: string) {
  vi.resetModules();
  vi.stubEnv("NEXT_PUBLIC_SUPABASE_URL", S);
  vi.stubEnv("NEXT_PUBLIC_IMAGE_CDN", cdnHost);
  return import("@/lib/cdn");
}
afterEach(() => vi.unstubAllEnvs());

describe("image CDN urls", () => {
  it("rewrites public storage urls only", async () => {
    const { cdn, cdnText, uncdn } = await load("https://tpac-img.x.workers.dev");
    const u = `${S}/storage/v1/object/public/product-images/a/b.webp`;
    expect(cdn(u)).toBe("https://tpac-img.x.workers.dev/storage/v1/object/public/product-images/a/b.webp");
    expect(uncdn(cdn(u))).toBe(u);
    expect(cdn(`${S}/storage/v1/object/sign/x.png?token=1`)).toBe(`${S}/storage/v1/object/sign/x.png?token=1`);
    expect(cdn("/products/a.webp")).toBe("/products/a.webp");
    expect(cdn(null)).toBeNull();
    expect(cdnText(JSON.stringify({ a: u, b: [u] }))).not.toContain(S);
  });
  it("leaves everything alone without a CDN address", async () => {
    const { cdn } = await load("");
    const u = `${S}/storage/v1/object/public/x.png`;
    expect(cdn(u)).toBe(u);
  });
});
