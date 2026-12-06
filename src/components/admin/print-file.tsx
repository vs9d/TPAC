"use client";
import { useState } from "react";
import { Download, Loader2 } from "lucide-react";
import { toast } from "@/components/ui/toast";
import { isNativeApp, shareFileInApp } from "@/lib/native-app";

/** One saved element, as stored with the order (canvas units, centre origin) + what's needed to draw it. */
export interface PrintObject {
  type: "image" | "text" | "shape";
  left: number; top: number; width: number; height: number; scaleX: number; scaleY: number;
  angle?: number; flipX?: boolean; flipY?: boolean; opacity?: number;
  url?: string | null; filters?: { grayscale?: boolean; invert?: boolean };
  text?: string; family?: string; fontSize?: number; fontWeight?: string | number; fontStyle?: string; underline?: boolean;
  textAlign?: string; charSpacing?: number; fill?: string | null; stroke?: string | null; strokeWidth?: number;
  path?: string; evenodd?: boolean;
}
export interface PrintArea { x: number; y: number; width: number; height: number; cm: { width: number; height: number } }

/** iPhone/iPad Safari can't hold a canvas over ~16.7 MP; computers can. */
const maxPixels = () => (/iPhone|iPad|iPod/.test(navigator.userAgent) || (navigator.maxTouchPoints > 1 && /Macintosh/.test(navigator.userAgent)) ? 16_000_000 : 60_000_000);

function loadImage(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.crossOrigin = "anonymous";
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error("image"));
    img.src = src;
  });
}

/** The box (in its own units) a shape's path fills, measured by the browser. */
function pathBox(d: string) {
  const svg = document.createElementNS("http://www.w3.org/2000/svg", "svg");
  svg.setAttribute("style", "position:absolute;width:0;height:0;overflow:hidden");
  const p = document.createElementNS("http://www.w3.org/2000/svg", "path");
  p.setAttribute("d", d);
  svg.appendChild(p);
  document.body.appendChild(svg);
  const b = p.getBBox();
  svg.remove();
  return b;
}

/**
 * Draws one placement exactly as the customer designed it — at print size, on a transparent background —
 * from the saved layout: the original uploaded files, the texts in their fonts, the shapes. 300 DPI
 * (lowered only when the phone's canvas can't hold that many pixels; the DPI is in the file name).
 */
export async function renderPlacement(area: PrintArea, objects: PrintObject[]): Promise<{ blob: Blob; dpi: number; w: number; h: number }> {
  let dpi = 300;
  const px = (cm: number, d: number) => Math.round((cm / 2.54) * d);
  const max = maxPixels();
  while (px(area.cm.width, dpi) * px(area.cm.height, dpi) > max && dpi > 100) dpi -= 25;
  const W = px(area.cm.width, dpi);
  const H = px(area.cm.height, dpi);
  // canvas units → print pixels: one scale both ways (nothing stretched), centred on the print area
  const k = Math.min(W / area.width, H / area.height);
  const ox = W / 2 - (area.x + area.width / 2) * k;
  const oy = H / 2 - (area.y + area.height / 2) * k;
  const canvas = document.createElement("canvas");
  canvas.width = W;
  canvas.height = H;
  const ctx = canvas.getContext("2d")!;
  // fonts first, so texts are drawn in the customer's font
  await Promise.all(objects.filter((o) => o.type === "text" && o.family).map((o) => document.fonts?.load(`${o.fontStyle === "italic" ? "italic " : ""}${o.fontWeight ?? 400} ${o.fontSize ?? 40}px ${o.family}`, o.text).catch(() => undefined)));
  for (const o of objects) {
    ctx.save();
    ctx.translate(ox + o.left * k, oy + o.top * k);
    ctx.rotate(((o.angle ?? 0) * Math.PI) / 180);
    ctx.scale(o.scaleX * k * (o.flipX ? -1 : 1), o.scaleY * k * (o.flipY ? -1 : 1));
    ctx.globalAlpha = o.opacity ?? 1;
    if (o.type === "image" && o.url) {
      const img = await loadImage(o.url);
      const f = [o.filters?.grayscale ? "grayscale(1)" : "", o.filters?.invert ? "invert(1)" : ""].filter(Boolean).join(" ");
      if (f) ctx.filter = f;
      ctx.drawImage(img, -o.width / 2, -o.height / 2, o.width, o.height);
    } else if (o.type === "text" && o.text) {
      const size = o.fontSize ?? 40;
      ctx.font = `${o.fontStyle === "italic" ? "italic " : ""}${o.fontWeight ?? 400} ${size}px ${o.family ?? "sans-serif"}`;
      ctx.textBaseline = "middle";
      ctx.direction = /[֐-ࣿ]/.test(o.text) ? "rtl" : "ltr";
      if (o.charSpacing) (ctx as CanvasRenderingContext2D & { letterSpacing?: string }).letterSpacing = `${(o.charSpacing / 1000) * size}px`;
      const lines = o.text.split("\n");
      const lineH = o.height / lines.length;
      const align = o.textAlign === "left" || o.textAlign === "right" ? o.textAlign : "center";
      ctx.textAlign = align;
      const x = align === "left" ? -o.width / 2 : align === "right" ? o.width / 2 : 0;
      lines.forEach((line, i) => {
        const y = -o.height / 2 + lineH * (i + 0.5);
        if (o.fill) { ctx.fillStyle = o.fill; ctx.fillText(line, x, y); }
        if (o.stroke && (o.strokeWidth ?? 0) > 0) { ctx.strokeStyle = o.stroke; ctx.lineWidth = o.strokeWidth!; ctx.lineJoin = "round"; ctx.strokeText(line, x, y); }
        if (o.underline) {
          const w = ctx.measureText(line).width;
          const x0 = align === "left" ? x : align === "right" ? x - w : x - w / 2;
          ctx.fillStyle = o.fill ?? o.stroke ?? "#000";
          ctx.fillRect(x0, y + size * 0.45, w, Math.max(1, size / 15));
        }
      });
    } else if (o.type === "shape" && o.path) {
      const b = pathBox(o.path);
      ctx.translate(-b.x - b.width / 2, -b.y - b.height / 2);
      const p = new Path2D(o.path);
      if (o.fill) { ctx.fillStyle = o.fill; ctx.fill(p, o.evenodd ? "evenodd" : "nonzero"); }
      if (o.stroke && (o.strokeWidth ?? 0) > 0) { ctx.strokeStyle = o.stroke; ctx.lineWidth = o.strokeWidth!; ctx.stroke(p); }
    }
    ctx.restore();
  }
  const blob = await new Promise<Blob | null>((r) => canvas.toBlob(r, "image/png"));
  if (!blob) throw new Error("export");
  return { blob, dpi, w: W, h: H };
}

function save(blob: Blob, name: string) {
  // inside the phone app there are no browser downloads: the share sheet saves it (Files / Photos)
  if (isNativeApp()) { void shareFileInApp(blob, name, name).catch((e) => console.error(e)); return; }
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = name;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 5000);
}

export interface PlacementFile { key: string; label: string; area: PrintArea; objects: PrintObject[] }

/** "Download the print file" for one placement, or for all of them. */
export function PrintFileButton({ files, baseName, ar, all = false }: { files: PlacementFile[]; baseName: string; ar: boolean; all?: boolean }) {
  const [busy, setBusy] = useState(false);
  const usable = files.filter((f) => f.objects.length > 0);
  if (!usable.length) return null;
  const run = async () => {
    setBusy(true);
    try {
      for (const f of usable) {
        const r = await renderPlacement(f.area, f.objects);
        save(r.blob, `${baseName}-${f.key}-${f.area.cm.width}x${f.area.cm.height}cm-${r.dpi}dpi.png`);
      }
      toast.success(ar ? "نزل ملف الطباعة ✓" : "Print file downloaded ✓");
    } catch {
      toast.error(ar ? "ما قدرنا نجهّز الملف — جرّب مرة ثانية أو من كمبيوتر" : "Couldn't make the file — try again or on a computer");
    } finally {
      setBusy(false);
    }
  };
  return (
    <button type="button" onClick={() => void run()} disabled={busy} className={all ? "btn btn-brand h-12 w-full gap-2" : "inline-flex min-h-11 items-center gap-1.5 rounded-full border border-ink bg-paper px-4 text-sm font-bold"}>
      {busy ? <Loader2 className="size-4 animate-spin" /> : <Download className="size-4" />}
      {all ? (ar ? `نزّل ملفات الطباعة (${usable.length}) — PNG شفاف 300 DPI` : `Download print files (${usable.length}) — transparent PNG 300 DPI`) : (ar ? "ملف الطباعة PNG" : "Print file (PNG)")}
    </button>
  );
}
