import { afterAll, beforeAll, expect, it } from "vitest";
import { Api, adminLogin, startServer, type Ctx } from "./helpers.js";

let ctx: Ctx, admin: Api;
beforeAll(async () => { ctx = await startServer(); admin = (await adminLogin(ctx.base)).api; });
afterAll(async () => { await ctx.close(); });

it("home pictures: starts with extras, takes the admin's list and refuses bad ones", async () => {
  const hero = async () => (await new Api(ctx.base).ok("GET", "/config")).home_hero;
  const before = await hero();
  expect(before.slides.length).toBe(2); expect(before.seconds).toBe(5);
  const slide = { image_url: "/uploads/public/images/abc-1.jpg", title_ar: "عرض", link: "/gifts" };
  await admin.ok("PUT", "/admin/settings/home_hero", { slides: [slide], seconds: 7 });
  expect(await hero()).toMatchObject({ seconds: 7, slides: [{ ...slide, title_en: "" }] });
  const refused = async (v: object) => expect((await admin.put("/admin/settings/home_hero", v)).status).toBe(400);
  await refused({ slides: [{ ...slide, image_url: "javascript:alert(1)" }] }); await refused({ slides: [{ ...slide, link: "https://evil.example" }] });
  await refused({ slides: [{ ...slide, link: "//evil.example" }] }); await refused({ slides: Array(8).fill(slide) }); await refused({ seconds: 1 }); await refused({ slides: [{ title_ar: "بدون صورة" }] });
  await admin.ok("PUT", "/admin/settings/home_hero", { slides: before.slides, seconds: 5 });
});
