/**
 * Phone cameras give 2–4 MB photos; the server keeps them on a small disk. Before an upload, a photo is
 * redrawn at most `maxSide` pixels on its long side as JPEG (≈150–300 KB). Anything that is not a
 * re-encodable photo (PDF, sounds, GIF, SVG) or is already small goes as it is, and so does a photo the
 * browser cannot decode.
 */
const PHOTO = /^image\/(jpeg|jpg|png|webp|heic|heif)$/i;

export async function shrinkImage(file: File, maxSide = 1600, quality = 0.78): Promise<File> {
  if (!PHOTO.test(file.type) || file.size < 350 * 1024 || typeof createImageBitmap !== "function") return file;
  try {
    const bmp = await createImageBitmap(file, { imageOrientation: "from-image" } as ImageBitmapOptions);
    const k = Math.min(1, maxSide / Math.max(bmp.width, bmp.height));
    const w = Math.max(1, Math.round(bmp.width * k)), h = Math.max(1, Math.round(bmp.height * k));
    const c = document.createElement("canvas");
    c.width = w; c.height = h;
    const g = c.getContext("2d");
    if (!g) return file;
    g.fillStyle = "#fff"; g.fillRect(0, 0, w, h); // a transparent PNG gets a white background, not black
    g.drawImage(bmp, 0, 0, w, h);
    bmp.close?.();
    const blob = await new Promise<Blob | null>((ok) => c.toBlob(ok, "image/jpeg", quality));
    if (!blob || blob.size >= file.size) return file;
    const name = (file.name.replace(/\.[^.]+$/, "") || "photo") + ".jpg";
    return new File([blob], name, { type: "image/jpeg", lastModified: Date.now() });
  } catch {
    return file;
  }
}

/** The same form with every photo in it shrunk. */
export async function shrinkForm(form: FormData): Promise<FormData> {
  const out = new FormData();
  for (const [k, v] of form.entries()) {
    if (v instanceof File) { const f = await shrinkImage(v); out.append(k, f, f.name); } else out.append(k, v);
  }
  return out;
}
