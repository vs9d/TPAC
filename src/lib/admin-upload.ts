"use client";
import { createClient } from "@/lib/supabase/client";

export const MOCKUP_TYPES = ["image/jpeg", "image/png", "image/webp", "image/avif"];
export const MAX_MOCKUP_BYTES = 8 * 1024 * 1024;

/** Staff-only upload to the public product-images bucket (RLS enforces staff). Returns the public URL. */
export async function uploadProductImage(file: Blob, path: string, contentType: string): Promise<{ url: string; path: string }> {
  const supabase = createClient();
  const { error } = await supabase.storage.from("product-images").upload(path, file, { contentType, cacheControl: "31536000", upsert: false });
  if (error) throw new Error(error.message);
  return { url: supabase.storage.from("product-images").getPublicUrl(path).data.publicUrl, path };
}

/** Natural pixel size of an image file or URL. */
export async function imageSize(src: Blob | string): Promise<{ width: number; height: number }> {
  const url = typeof src === "string" ? src : URL.createObjectURL(src);
  try {
    const img = new Image();
    img.decoding = "async";
    img.src = url;
    await img.decode();
    return { width: img.naturalWidth, height: img.naturalHeight };
  } finally {
    if (typeof src !== "string") URL.revokeObjectURL(url);
  }
}

export function checkImageFile(file: File): string | null {
  if (!MOCKUP_TYPES.includes(file.type)) return "type";
  if (file.size > MAX_MOCKUP_BYTES) return "size";
  return null;
}

export const extOf = (type: string) => type.split("/")[1]!.replace("jpeg", "jpg");

/**
 * Make a photo light enough to serve as-is (the store doesn't resize images on the fly any more):
 * at most `max` px on its longest side, re-encoded as WebP (transparency kept). Small files, SVG and
 * GIF are left alone; if the browser can't re-encode, the original is kept.
 */
export async function shrinkForWeb(file: File, max = 2000): Promise<File> {
  if (!["image/jpeg", "image/png", "image/webp"].includes(file.type)) return file;
  try {
    const bmp = await createImageBitmap(file);
    const k = Math.min(1, max / Math.max(bmp.width, bmp.height));
    if (k === 1 && file.size < 400 * 1024) return file;
    const c = document.createElement("canvas");
    c.width = Math.round(bmp.width * k);
    c.height = Math.round(bmp.height * k);
    c.getContext("2d")!.drawImage(bmp, 0, 0, c.width, c.height);
    const blob = await new Promise<Blob | null>((r) => c.toBlob(r, "image/webp", 0.85));
    if (!blob || blob.type !== "image/webp" || blob.size >= file.size) return file;
    return new File([blob], file.name.replace(/\.\w+$/, "") + ".webp", { type: "image/webp" });
  } catch {
    return file;
  }
}
