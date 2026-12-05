/** Helpers for adding many designs at once (Admin → Products → Several products → From design files). */

export const MAX_BULK_FILES = 60;

const GENERIC = /^(img|image|dsc|dcim|pxl|photo|screenshot|screen shot|whatsapp|snapchat|pinterest|download|downloads|untitled|file|design|copy|scan|unnamed|pic)\b/i;

/**
 * A product name from a file name: "baghdad-nights.png" → "Baghdad Nights" (Arabic: "هودي Baghdad Nights"),
 * an Arabic file name is used as it is, and camera / download names ("IMG_2041", "8f3a…") become "هودي 12".
 */
export function bulkName(fileName: string, typeName: string, n: number): { ar: string; en: string } {
  const base = fileName.replace(/\.[a-z0-9]{2,5}$/i, "").replace(/[_\-.]+/g, " ").replace(/\s+/g, " ").trim();
  const letters = base.replace(/[^A-Za-z؀-ۿ]/g, "");
  const hexish = /^[0-9a-f ]{8,}$/i.test(base);
  if (!base || letters.length < 2 || hexish || GENERIC.test(base)) return { ar: `${typeName} ${n}`, en: "" };
  if (/[؀-ۿ]/.test(base)) return { ar: base.slice(0, 80), en: "" };
  const en = base.toLowerCase().replace(/\b[a-z]/g, (c) => c.toUpperCase()).slice(0, 60);
  return { ar: `${typeName} ${en}`.slice(0, 80), en };
}

/** Whether the image's edges are already see-through (a cut-out PNG): then there's no background to remove. */
export async function isTransparentEdge(url: string): Promise<boolean> {
  const img = new Image();
  img.src = url;
  await img.decode();
  const S = 64;
  const c = document.createElement("canvas");
  c.width = S; c.height = S;
  const ctx = c.getContext("2d", { willReadFrequently: true })!;
  ctx.drawImage(img, 0, 0, S, S);
  const d = ctx.getImageData(0, 0, S, S).data;
  let clear = 0, edge = 0;
  for (let i = 0; i < S; i++) {
    for (const [x, y] of [[i, 0], [i, S - 1], [0, i], [S - 1, i]] as const) {
      edge++;
      if (d[(y * S + x) * 4 + 3]! < 200) clear++;
    }
  }
  return clear / edge > 0.5;
}

/** The box around the visible pixels (alpha ≥ `min`), or null when the image is empty. Pure, for tests. */
export function opaqueBounds(data: Uint8ClampedArray | Uint8Array, w: number, h: number, min = 16) {
  let x0 = w, y0 = h, x1 = -1, y1 = -1;
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      if (data[(y * w + x) * 4 + 3]! >= min) {
        if (x < x0) x0 = x;
        if (x > x1) x1 = x;
        if (y < y0) y0 = y;
        if (y > y1) y1 = y;
      }
    }
  }
  return x1 < 0 ? null : { x: x0, y: y0, width: x1 - x0 + 1, height: y1 - y0 + 1 };
}

/**
 * Cuts the empty see-through margins off a cut-out design, so "80% of the print area" means the design
 * itself and not the blank space around it. Returns null when there's nothing worth cutting.
 */
export async function trimTransparent(url: string, maxBytes = 8 * 1024 * 1024): Promise<{ blob: Blob; width: number; height: number } | null> {
  const img = new Image();
  img.src = url;
  await img.decode();
  const w = img.naturalWidth, h = img.naturalHeight;
  const c = document.createElement("canvas");
  c.width = w; c.height = h;
  const ctx = c.getContext("2d", { willReadFrequently: true })!;
  ctx.drawImage(img, 0, 0);
  const b = opaqueBounds(ctx.getImageData(0, 0, w, h).data, w, h);
  // less than ~3% blank on every side: leave the file as it is
  if (!b || (b.width >= w * 0.94 && b.height >= h * 0.94)) return null;
  const pad = Math.round(Math.max(b.width, b.height) * 0.01);
  const x = Math.max(0, b.x - pad), y = Math.max(0, b.y - pad);
  const cw = Math.min(w, b.x + b.width + pad) - x, ch = Math.min(h, b.y + b.height + pad) - y;
  const out = document.createElement("canvas");
  out.width = cw; out.height = ch;
  out.getContext("2d")!.drawImage(c, x, y, cw, ch, 0, 0, cw, ch);
  const blob = await new Promise<Blob | null>((r) => out.toBlob(r, "image/png"));
  return blob && blob.size <= maxBytes ? { blob, width: cw, height: ch } : null;
}
