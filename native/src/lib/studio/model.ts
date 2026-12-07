import { ARTBOARD, GARMENTS, LOCATION_VIEW, luminance, type GarmentType, type PrintArea, type PrintLocation } from "@site/garments";
import { fitInArtboard, podArea, podAreas, podPhoto, viewOf, type PodTemplate, type StudioView } from "@site/pod-templates";
import { shapeById } from "@site/design-assets";

export { ARTBOARD, LOCATION_VIEW, fitInArtboard, podArea, podAreas, podPhoto, viewOf, luminance, GARMENTS };
export type { GarmentType, PrintArea, PrintLocation, PodTemplate, StudioView };

/** What the studio data call returns (thetpac.com/design's loadStudioData, without the web fonts). */
export interface Garment { code: GarmentType; name_ar: string; name_en: string; base_price: number; color_ids: string[]; sizes: string[]; print_locations: string[]; sort_order: number }
export interface Location { code: PrintLocation; name_ar: string; name_en: string; price: number; sort_order: number }
export interface Option { id: string; group_code: "method" | "finish" | "fabric" | "package" | "addon"; code: string; name_ar: string; name_en: string; description_ar: string | null; description_en: string | null; price: number; is_default: boolean }
export interface Color { id: string; code: string; name_ar: string; name_en: string; hex: string }
export interface Settings { lead_days_min: number; lead_days_max: number; rush_days: number; notice_ar: string; notice_en: string; min_dpi: number }
export interface StudioData {
  garments: Garment[]; locations: Location[]; options: Option[]; tiers: { min_qty: number; discount_percent: number }[];
  settings: Settings; faq: { q_ar: string; a_ar: string; q_en: string; a_en: string }[]; templates: Record<string, PodTemplate | null>; colors: Color[]; open: boolean;
}

/**
 * One element of a design. Positions are the website's: the 600 × 700 artboard, centre origin,
 * so the production sheet draws the app's designs exactly like the website's.
 */
export interface Obj {
  id: string;
  kind: "image" | "text" | "shape";
  location: PrintLocation;
  left: number; top: number;
  /** uniform scale (the studio never stretches) */
  scale: number;
  angle: number;
  flipX?: boolean;
  opacity?: number;
  /** unscaled size in artboard units (images / shapes: their own size; texts: measured) */
  width: number; height: number;
  hidden?: boolean; locked?: boolean;
  // image
  artwork_id?: string; uri?: string; svg?: string; px?: number; label?: string; filters?: { grayscale?: boolean; invert?: boolean };
  // text
  text?: string; font?: string; weight?: 400 | 700; size?: number; italic?: boolean; underline?: boolean;
  align?: "left" | "center" | "right"; charSpacing?: number; lineHeight?: number;
  // text + shape
  fill?: string | null; stroke?: string | null; strokeWidth?: number;
  shape_id?: string;
  /** a group order member's printed name */
  groupName?: boolean;
}

export const uid = () => `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 8)}`;
export const isArabic = (s: string) => /[؀-ۿ]/.test(s);
/** Ink that reads on the garment colour (the website's autoFill). */
export const autoInk = (hex: string) => (luminance(hex) < 0.45 ? "#FFFFFF" : "#111111");

/* ------------------------------------------------------------------ geometry */

/** Bounding box of a rotated, scaled element (artboard units). */
export function bbox(o: Pick<Obj, "left" | "top" | "width" | "height" | "scale" | "angle">) {
  const r = (o.angle * Math.PI) / 180;
  const w = o.width * o.scale;
  const h = o.height * o.scale;
  const bw = Math.abs(w * Math.cos(r)) + Math.abs(h * Math.sin(r));
  const bh = Math.abs(w * Math.sin(r)) + Math.abs(h * Math.cos(r));
  return { x: o.left - bw / 2, y: o.top - bh / 2, w: bw, h: bh };
}

/** Keeps an element inside its print area: shrinks it if it is bigger, then slides it back in (as the website does). */
export function constrain<T extends Obj>(o: T, a: PrintArea): T {
  let out = { ...o };
  let b = bbox(out);
  const k = Math.min(1, a.width / Math.max(1e-6, b.w), a.height / Math.max(1e-6, b.h));
  if (k < 1) {
    out = { ...out, scale: out.scale * k * 0.999 };
    b = bbox(out);
  }
  let dx = 0;
  let dy = 0;
  if (b.x < a.x) dx = a.x - b.x;
  else if (b.x + b.w > a.x + a.width) dx = a.x + a.width - (b.x + b.w);
  if (b.y < a.y) dy = a.y - b.y;
  else if (b.y + b.h > a.y + a.height) dy = a.y + a.height - (b.y + b.h);
  return dx || dy ? { ...out, left: out.left + dx, top: out.top + dy } : out;
}

/** Size of an element on the garment, in cm. */
export function sizeCm(o: Obj, a: PrintArea) {
  const b = bbox(o);
  const k = Math.min(a.cm.width / a.width, a.cm.height / a.height);
  return { w: b.w * k, h: b.h * k };
}

/** Print resolution of an uploaded image at its current size. */
export const dpiOf = (o: Obj, a: PrintArea) => (o.kind === "image" && o.px ? Math.round(o.px / Math.max(0.1, sizeCm(o, a).w / 2.54)) : null);

/** Region shown for a placement: the whole view, or a close-up for the chest / sleeves (like the website's camera). */
export function focusOf(t: PodTemplate | null, garment: GarmentType, loc: PrintLocation) {
  const own = viewOf(t, loc);
  if (loc === "front" || loc === "back" || own === "right" || own === "left" || own === "hood") return { x: 0, y: 0, w: ARTBOARD.width };
  const a = podArea(t, garment, loc);
  const w = Math.min(ARTBOARD.width, Math.max(a.width, a.height) * 6);
  const h = (w * ARTBOARD.height) / ARTBOARD.width;
  const x = Math.max(0, Math.min(ARTBOARD.width - w, a.x + a.width / 2 - w / 2));
  const y = Math.max(0, Math.min(ARTBOARD.height - h, a.y + a.height / 2 - h / 2));
  return { x, y, w };
}

/* ------------------------------------------------------------------ shapes */

const boxCache = new Map<string, { x: number; y: number; width: number; height: number }>();
/** The exact box a shape's SVG path fills (curves and arcs sampled), like the browser's getBBox. */
export function pathBox(d: string) {
  const hit = boxCache.get(d);
  if (hit) return hit;
  const toks = d.match(/[a-zA-Z]|-?\d*\.?\d+(?:e[-+]?\d+)?/g) ?? [];
  let i = 0;
  let cmd = "";
  let x = 0, y = 0, sx = 0, sy = 0, cx = 0, cy = 0, qx = 0, qy = 0;
  let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
  const add = (px: number, py: number) => { minX = Math.min(minX, px); maxX = Math.max(maxX, px); minY = Math.min(minY, py); maxY = Math.max(maxY, py); };
  const num = () => Number(toks[i++]);
  const isNum = () => i < toks.length && !/^[a-zA-Z]$/.test(toks[i]!);
  const cubic = (x0: number, y0: number, x1: number, y1: number, x2: number, y2: number, x3: number, y3: number) => {
    for (let s = 1; s <= 16; s++) {
      const t = s / 16, u = 1 - t;
      add(u * u * u * x0 + 3 * u * u * t * x1 + 3 * u * t * t * x2 + t * t * t * x3, u * u * u * y0 + 3 * u * u * t * y1 + 3 * u * t * t * y2 + t * t * t * y3);
    }
  };
  const quad = (x0: number, y0: number, x1: number, y1: number, x2: number, y2: number) => {
    for (let s = 1; s <= 12; s++) {
      const t = s / 12, u = 1 - t;
      add(u * u * x0 + 2 * u * t * x1 + t * t * x2, u * u * y0 + 2 * u * t * y1 + t * t * y2);
    }
  };
  const arc = (x0: number, y0: number, rx: number, ry: number, phi: number, large: number, sweep: number, x1: number, y1: number) => {
    // SVG arc → centre parameterisation (spec F.6.5), then sampled
    if (!rx || !ry) return add(x1, y1);
    const p = (phi * Math.PI) / 180, cos = Math.cos(p), sin = Math.sin(p);
    const dx = (x0 - x1) / 2, dy = (y0 - y1) / 2;
    const xp = cos * dx + sin * dy, yp = -sin * dx + cos * dy;
    rx = Math.abs(rx); ry = Math.abs(ry);
    const l = (xp * xp) / (rx * rx) + (yp * yp) / (ry * ry);
    if (l > 1) { rx *= Math.sqrt(l); ry *= Math.sqrt(l); }
    const num2 = rx * rx * ry * ry - rx * rx * yp * yp - ry * ry * xp * xp;
    const co = (large === sweep ? -1 : 1) * Math.sqrt(Math.max(0, num2 / (rx * rx * yp * yp + ry * ry * xp * xp)));
    const cxp = (co * rx * yp) / ry, cyp = (-co * ry * xp) / rx;
    const ccx = cos * cxp - sin * cyp + (x0 + x1) / 2, ccy = sin * cxp + cos * cyp + (y0 + y1) / 2;
    const ang = (ux: number, uy: number, vx: number, vy: number) => Math.atan2(ux * vy - uy * vx, ux * vx + uy * vy);
    const t1 = ang(1, 0, (xp - cxp) / rx, (yp - cyp) / ry);
    let dt = ang((xp - cxp) / rx, (yp - cyp) / ry, (-xp - cxp) / rx, (-yp - cyp) / ry);
    if (!sweep && dt > 0) dt -= 2 * Math.PI;
    if (sweep && dt < 0) dt += 2 * Math.PI;
    for (let s = 1; s <= 24; s++) {
      const t = t1 + (dt * s) / 24;
      add(ccx + rx * Math.cos(t) * cos - ry * Math.sin(t) * sin, ccy + rx * Math.cos(t) * sin + ry * Math.sin(t) * cos);
    }
  };
  while (i < toks.length) {
    if (/^[a-zA-Z]$/.test(toks[i]!)) cmd = toks[i++]!;
    const rel = cmd === cmd.toLowerCase();
    const C = cmd.toUpperCase();
    const ox = rel ? x : 0, oy = rel ? y : 0;
    if (C === "Z") { x = sx; y = sy; if (!isNum()) continue; }
    else if (C === "M") { x = ox + num(); y = oy + num(); sx = x; sy = y; add(x, y); cmd = rel ? "l" : "L"; }
    else if (C === "L") { x = ox + num(); y = oy + num(); add(x, y); }
    else if (C === "H") { x = (rel ? x : 0) + num(); add(x, y); }
    else if (C === "V") { y = (rel ? y : 0) + num(); add(x, y); }
    else if (C === "C") { const x1 = ox + num(), y1 = oy + num(); cx = ox + num(); cy = oy + num(); const nx = ox + num(), ny = oy + num(); cubic(x, y, x1, y1, cx, cy, nx, ny); x = nx; y = ny; }
    else if (C === "S") { const x1 = 2 * x - cx, y1 = 2 * y - cy; cx = ox + num(); cy = oy + num(); const nx = ox + num(), ny = oy + num(); cubic(x, y, x1, y1, cx, cy, nx, ny); x = nx; y = ny; }
    else if (C === "Q") { qx = ox + num(); qy = oy + num(); const nx = ox + num(), ny = oy + num(); quad(x, y, qx, qy, nx, ny); x = nx; y = ny; }
    else if (C === "T") { qx = 2 * x - qx; qy = 2 * y - qy; const nx = ox + num(), ny = oy + num(); quad(x, y, qx, qy, nx, ny); x = nx; y = ny; }
    else if (C === "A") { const rx = num(), ry = num(), phi = num(), la = num(), sw = num(); const nx = ox + num(), ny = oy + num(); arc(x, y, rx, ry, phi, la, sw, nx, ny); x = nx; y = ny; }
    else i++;
    if (C !== "C" && C !== "S") { cx = x; cy = y; }
  }
  const box = Number.isFinite(minX) ? { x: minX, y: minY, width: maxX - minX, height: maxY - minY } : { x: 0, y: 0, width: 100, height: 100 };
  boxCache.set(d, box);
  return box;
}
export const shapeDef = shapeById;

/* ------------------------------------------------------------------ payload */

/** The design as the website saves it (designSchema objects): same keys, same units. */
export function toPayload(objs: Obj[]) {
  return objs.filter((o) => !o.hidden).map((o) => {
    const base = {
      type: o.kind, location: o.location, left: o.left, top: o.top,
      scaleX: o.scale * (o.flipX ? -1 : 1), scaleY: o.scale, angle: o.angle,
      width: Math.max(1, o.width), height: Math.max(1, o.height), flipX: false, flipY: false, opacity: o.opacity ?? 1,
    };
    if (o.kind === "image") return { ...base, artwork_id: o.artwork_id, filters: o.filters };
    const hex = (v?: string | null) => (v && /^#[0-9a-fA-F]{6}$/.test(v) ? v.toUpperCase() : null);
    if (o.kind === "shape") return { ...base, shape_id: o.shape_id, fill: hex(o.fill), stroke: hex(o.stroke), strokeWidth: o.strokeWidth ?? 0 };
    return {
      ...base,
      text: (o.text ?? "").slice(0, 200), fill: hex(o.fill), stroke: hex(o.stroke), strokeWidth: o.strokeWidth ?? 0,
      fontFamily: o.font, fontLabel: o.font, fontSize: o.size, fontWeight: o.weight ?? 400, fontStyle: o.italic ? "italic" : "normal",
      underline: !!o.underline, textAlign: o.align ?? "center", charSpacing: o.charSpacing ?? 0, lineHeight: o.lineHeight ?? 1.16,
    };
  });
}

/** A saved/community layout (the website's Fabric JSON) → studio elements. */
export function fromFabric(list: Record<string, unknown>[], site: string): Obj[] {
  const out: Obj[] = [];
  for (const r of list) {
    const kind = r.tpacKind as Obj["kind"] | undefined;
    if (!kind || !r.tpacLocation) continue;
    const n = (k: string, d = 0) => (typeof r[k] === "number" ? (r[k] as number) : d);
    const sx = n("scaleX", 1);
    const base: Obj = {
      id: (r.tpacId as string) || uid(), kind, location: r.tpacLocation as PrintLocation,
      left: n("left"), top: n("top"), scale: Math.abs(sx), angle: n("angle"), flipX: sx < 0 || !!r.flipX, opacity: n("opacity", 1),
      width: n("width", 100), height: n("height", 100), hidden: !!r.tpacHidden, locked: !!r.tpacLocked,
    };
    // Fabric keeps left/top at the origin it was created with; the studio uses the centre
    if (r.originX === "left") base.left += (base.width * base.scale) / 2;
    if (r.originY === "top") base.top += (base.height * base.scale) / 2;
    const color = (v: unknown) => (typeof v === "string" && /^#[0-9a-fA-F]{6}$/.test(v) ? v : null);
    if (kind === "image") {
      const src = String(r.src ?? "");
      out.push({ ...base, artwork_id: r.tpacArtworkId as string, uri: src.startsWith("/") ? site + src : src, label: r.tpacLabel as string | undefined, px: n("tpacPx") || undefined, filters: r.tpacFilters as Obj["filters"] });
    } else if (kind === "shape") {
      out.push({ ...base, shape_id: r.tpacShape as string, fill: color(r.fill), stroke: color(r.stroke), strokeWidth: n("strokeWidth") });
    } else {
      const fw = r.fontWeight;
      out.push({
        ...base, text: String(r.text ?? ""), font: (r.tpacFontLabel as string) || "Cairo", weight: fw === "bold" || Number(fw) >= 600 ? 700 : 400, size: n("fontSize", 40),
        italic: r.fontStyle === "italic", underline: !!r.underline, align: (["left", "center", "right"].includes(String(r.textAlign)) ? r.textAlign : "center") as Obj["align"],
        charSpacing: n("charSpacing"), lineHeight: n("lineHeight", 1.16), fill: color(r.fill), stroke: color(r.stroke), strokeWidth: n("strokeWidth"), groupName: !!r.tpacGroupName,
      });
    }
  }
  return out;
}

/** Studio elements → the website's Fabric JSON (what community publishing and shared couple links store). */
export function toFabric(objs: Obj[]) {
  return objs.map((o) => {
    const common = {
      originX: "center", originY: "center", left: o.left, top: o.top, scaleX: o.scale * (o.flipX ? -1 : 1), scaleY: o.scale, angle: o.angle, opacity: o.opacity ?? 1,
      width: o.width, height: o.height, tpacId: o.id, tpacKind: o.kind, tpacLocation: o.location, tpacHidden: !!o.hidden, tpacLocked: !!o.locked,
    };
    if (o.kind === "image") return { ...common, type: "Image", tpacArtworkId: o.artwork_id, tpacLabel: o.label, tpacPx: o.px, tpacFilters: o.filters, src: o.uri?.startsWith("http") ? o.uri : "" };
    if (o.kind === "shape") return { ...common, type: "Path", tpacShape: o.shape_id, path: shapeById(o.shape_id ?? "")?.path, fill: o.fill ?? "", stroke: o.stroke ?? null, strokeWidth: o.strokeWidth ?? 0 };
    return {
      ...common, type: "IText", text: o.text, fontFamily: o.font, tpacFontLabel: o.font, fontSize: o.size, fontWeight: o.weight ?? 400, fontStyle: o.italic ? "italic" : "normal",
      underline: !!o.underline, textAlign: o.align ?? "center", charSpacing: o.charSpacing ?? 0, lineHeight: o.lineHeight ?? 1.16,
      fill: o.fill ?? "rgba(0,0,0,0)", stroke: o.stroke ?? null, strokeWidth: o.strokeWidth ?? 0, paintFirst: "stroke", tpacGroupName: !!o.groupName,
    };
  });
}

/** The garment drawing used when the admin has no photo for a view (the website's built-in SVG). */
export { garmentSvg } from "@site/garments";
