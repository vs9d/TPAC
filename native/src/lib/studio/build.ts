import QRCode from "qrcode";
import JsBarcode from "jsbarcode";
import { TEMPLATES, TEXT_PRESETS_UI, type TemplateItem, type TextPreset } from "@site/design-assets";
import { fontByLabel, loadFont } from "./fonts";
import { autoInk, constrain, isArabic, pathBox, shapeDef, uid, type Obj, type PrintArea, type PrintLocation } from "./model";

export { TEMPLATES, TEXT_PRESETS_UI };
export type { TextPreset };

const SMALL: PrintLocation[] = ["left_chest", "sleeve", "sleeve_left", "hood"];

/** A text element in a preset look (the website's makeText). Its size is measured once it is drawn. */
export async function makeText(o: { preset?: string; text: string; loc: PrintLocation; area: PrintArea; garmentHex: string; isAr: boolean; size?: number; fill?: string; dx?: number; dy?: number }): Promise<Obj> {
  const preset = TEXT_PRESETS_UI.find((p) => p.id === (o.preset ?? (o.isAr ? "kufi" : "impact"))) ?? TEXT_PRESETS_UI[0]!;
  const font = fontByLabel(preset.font);
  const weight = (font.weights === 2 ? preset.weight : 400) >= 600 ? 700 : 400;
  await loadFont(font.label, weight as 400 | 700);
  const ink = autoInk(o.garmentHex);
  const small = SMALL.includes(o.loc);
  const text = preset.upper && !isArabic(o.text) ? o.text.toUpperCase() : o.text;
  const size = o.size ?? (small ? Math.round(preset.size * 0.4) : preset.size);
  const fill = o.fill ?? (preset.fill === "auto" ? ink : preset.fill);
  return {
    id: uid(), kind: "text", location: o.loc,
    left: o.area.x + o.area.width / 2 + (o.dx ?? 0) * o.area.width, top: o.area.y + o.area.height / 2 + (o.dy ?? 0) * o.area.height,
    scale: 1, angle: 0,
    // a first guess until the text is measured on screen
    width: Math.max(20, text.length * size * 0.55), height: size * 1.3,
    text, font: font.label, weight: weight as 400 | 700, size, fill: fill ?? null,
    stroke: preset.stroke ? (preset.stroke === "auto" ? ink : preset.stroke) : null, strokeWidth: preset.strokeWidth ?? 0,
    charSpacing: isArabic(o.text) ? 0 : preset.charSpacing ?? 0, align: "center", lineHeight: 1.16,
  };
}

/** A shape from the library, 45% of the placement (the website's addShape). */
export function makeShape(id: string, loc: PrintLocation, a: PrintArea, garmentHex: string, over?: { size?: number; fill?: string; dx?: number; dy?: number }): Obj | null {
  const def = shapeDef(id);
  if (!def) return null;
  const b = pathBox(def.path);
  const target = over?.size ? Math.min(over.size, a.width, a.height) : Math.min(a.width, a.height) * 0.45;
  const k = target / Math.max(b.width || 100, b.height || 100);
  return constrain({
    id: uid(), kind: "shape", location: loc, shape_id: id, fill: over?.fill ?? autoInk(garmentHex), stroke: null, strokeWidth: 0,
    left: a.x + a.width / 2 + (over?.dx ?? 0) * a.width, top: a.y + a.height / 2 + (over?.dy ?? 0) * a.height,
    width: b.width, height: b.height, scale: k, angle: 0,
  }, a);
}

/** An uploaded picture, fitted to 85% of the placement (the website's onUpload). */
export function makeImage(up: { id: string; uri: string; width: number; height: number; px?: number | null; label?: string; svg?: string }, loc: PrintLocation, a: PrintArea): Obj {
  const k = Math.min((a.width * 0.85) / Math.max(1, up.width), (a.height * 0.85) / Math.max(1, up.height));
  return {
    id: uid(), kind: "image", location: loc, artwork_id: up.id, uri: up.uri, svg: up.svg, px: up.px ?? up.width, label: up.label,
    left: a.x + a.width / 2, top: a.y + a.height / 2, width: up.width, height: up.height, scale: k, angle: 0,
  };
}

/** A ready-made idea: its texts and shapes on their placements (a couple idea fills both pieces). */
export async function templateItems(items: TemplateItem[], ctx: { allowed: string[]; area: (l: PrintLocation) => PrintArea; garmentHex: string; isAr: boolean }): Promise<Obj[]> {
  const out: Obj[] = [];
  for (const item of items) {
    if (!ctx.allowed.includes(item.location)) continue;
    const a = ctx.area(item.location);
    if (item.kind === "text") {
      out.push(await makeText({ preset: item.preset, text: ctx.isAr ? item.ar : item.en, loc: item.location, area: a, garmentHex: ctx.garmentHex, isAr: ctx.isAr, size: item.size, fill: item.fill, dx: item.dx, dy: item.dy }));
    } else {
      const s = makeShape(item.shape, item.location, a, ctx.garmentHex, { size: item.size, fill: item.fill, dx: item.dx, dy: item.dy });
      if (s) out.push(s);
    }
  }
  return out;
}

/** A QR code or a Code 128 barcode as an SVG drawing in the garment's ink (uploaded like any artwork). */
export async function codeSvg(kind: "qr" | "barcode", value: string, ink: string): Promise<{ svg: string; width: number; height: number }> {
  if (kind === "qr") {
    const svg = await QRCode.toString(value.slice(0, 300), { type: "svg", margin: 0, errorCorrectionLevel: "M", color: { dark: ink, light: "#ffffff00" } });
    const m = /viewBox="0 0 (\d+) (\d+)"/.exec(svg);
    const n = m ? Number(m[1]) : 33;
    // a fixed pixel size so the print resolution reads as sharp (it is a vector anyway)
    return { svg: svg.replace("<svg ", `<svg width="${n * 20}" height="${n * 20}" `), width: n * 20, height: n * 20 };
  }
  const data: { encodings?: { data: string; text: string }[] } = {};
  JsBarcode(data, value.slice(0, 60), { format: "CODE128" });
  const bits = (data.encodings ?? []).map((e) => e.data).join("");
  if (!bits) throw new Error("barcode");
  const bar = 2;
  const h = 70;
  const w = bits.length * bar;
  const rects = [...bits].map((b, i) => (b === "1" ? `<rect x="${i * bar}" y="0" width="${bar}" height="${h}"/>` : "")).join("");
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h + 22}" viewBox="0 0 ${w} ${h + 22}"><g fill="${ink}">${rects}</g><text x="${w / 2}" y="${h + 18}" text-anchor="middle" font-family="monospace" font-size="16" fill="${ink}">${value.slice(0, 60).replace(/[<&>"]/g, "")}</text></svg>`;
  return { svg, width: w, height: h + 22 };
}
