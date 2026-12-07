import * as DocumentPicker from "expo-document-picker";
import { rpc } from "./api";
import { getSupabase } from "./supabase";
import type { Picked } from "./creators";

export type Purpose = "design" | "bulk" | "review";
export interface Uploaded { id: string; width: number | null; height: number | null; uri: string; name: string; type: string }
export const MAX_UPLOAD = 15 * 1024 * 1024;

/**
 * A customer's file → the website's private uploads, the same three steps as thetpac.com:
 * a one-time signed URL, a direct upload, then the server checks the file before it can be used.
 */
export async function uploadFile(file: { uri: string; type: string; name?: string; body?: ArrayBuffer }, purpose: Purpose): Promise<Uploaded> {
  const body = file.body ?? (await (await fetch(file.uri)).arrayBuffer());
  if (body.byteLength > MAX_UPLOAD) throw new Error("fileSize");
  const sign = await rpc<{ ok: boolean; path?: string; token?: string; error?: string }>("uploads.sign", { purpose, type: file.type, size: body.byteLength });
  if (!sign.ok || !sign.path || !sign.token) throw new Error(sign.error ?? "upload_failed");
  const sb = await getSupabase();
  if (!sb) throw new Error("offline");
  const { error } = await sb.storage.from("design-uploads").uploadToSignedUrl(sign.path, sign.token, body, { contentType: file.type });
  if (error) throw new Error("upload_failed");
  const name = file.name ?? sign.path.split("/").pop() ?? "file";
  const done = await rpc<{ ok: boolean; id?: string; width?: number | null; height?: number | null; error?: string }>("uploads.complete", { path: sign.path, original_name: name });
  if (!done.ok || !done.id) throw new Error(done.error ?? "upload_failed");
  return { id: done.id, width: done.width ?? null, height: done.height ?? null, uri: file.uri, name, type: file.type };
}

export const uploadPicked = (p: Picked, purpose: Purpose) => uploadFile({ uri: p.uri, type: p.type }, purpose);

/** Any file the website accepts for quotes: images or PDF. */
export async function pickDocument(): Promise<{ uri: string; type: string; name: string } | null> {
  const r = await DocumentPicker.getDocumentAsync({ type: ["image/png", "image/jpeg", "image/webp", "image/svg+xml", "application/pdf"], copyToCacheDirectory: true, multiple: false });
  if (r.canceled || !r.assets[0]) return null;
  const a = r.assets[0];
  return { uri: a.uri, type: a.mimeType ?? (a.name.toLowerCase().endsWith(".pdf") ? "application/pdf" : "image/jpeg"), name: a.name };
}

export const uploadError = (e: unknown, isAr: boolean) => {
  const m = (e as Error)?.message;
  if (m === "fileSize") return isAr ? "الملف أكبر من ١٥ ميغا" : "File is over 15 MB";
  if (m === "invalid_file" || m === "fileType") return isAr ? "نوع الملف غير مدعوم" : "File type not supported";
  if (m === "rate_limited") return isAr ? "رفعت ملفات هواية — جرّب بعد شوي" : "Too many uploads — try again shortly";
  if (m === "uploads_disabled") return isAr ? "رفع الصور متوقف حالياً" : "Uploads are paused right now";
  return isAr ? "ما انرفع الملف — جرّب مرة ثانية" : "Upload failed — try again";
};
