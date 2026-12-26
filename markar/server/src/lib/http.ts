import type { NextFunction, Request, Response } from "express";
import multer from "multer";
import { mkdirSync } from "node:fs";
import { open, unlink } from "node:fs/promises";
import { extname, join } from "node:path";
import { randomUUID } from "node:crypto";
import { config } from "../config.js";
import { AppError, bad } from "./errors.js";

/** Refusals worth a line in the security log (the alert thresholds live in services/security.ts). */
const SECURITY_CODES: Record<string, string> = { forbidden: "forbidden", otp_invalid: "otp_invalid", otp_locked: "otp_invalid",
  invalid_signature: "payment_forged", token_invalid: "token_invalid", refresh_invalid: "refresh_invalid", gateway_mismatch: "payment_forged", amount_mismatch: "payment_forged", file_type: "upload_rejected" };

export function errorHandler(err: any, req: Request, res: Response, _next: NextFunction) {
  if (err instanceof AppError && SECURITY_CODES[err.code]) {
    void import("../services/security.js").then((m) => m.logSecurity(SECURITY_CODES[err.code], req, req.auth ? `${req.auth.type}:${req.auth.id}` : null, { code: err.code }));
  }
  if (err instanceof AppError) void import("../services/analytics.js").then((m) => m.trackError(req, err.status, err.code, err.message, err.details));
  else if (!(err instanceof multer.MulterError) && err?.type !== "entity.parse.failed") void import("../services/analytics.js").then((m) => m.trackError(req, 500, "server_error", String(err?.message ?? err)));
  if (err instanceof AppError) return res.status(err.status).json({ error: { code: err.code, message: err.message, details: err.details } });
  if (err?.type === "entity.parse.failed") return res.status(400).json({ error: { code: "bad_json", message: "صيغة الطلب غير صحيحة" } });
  if (err instanceof multer.MulterError) return res.status(400).json({ error: { code: "upload", message: "الملف كبير جداً أو غير مدعوم" } });
  console.error(err);
  res.status(500).json({ error: { code: "server_error", message: "حدث خطأ غير متوقع، حاول مجدداً" } });
}

const ALLOWED = new Set([".jpg", ".jpeg", ".png", ".webp", ".pdf"]);
export function uploader(sub: "private" | "public") {
  const dir = join(config.uploadDir, sub);
  mkdirSync(dir, { recursive: true });
  return multer({
    storage: multer.diskStorage({ destination: dir, filename: (_r, f, cb) => cb(null, `${randomUUID()}${extname(f.originalname).toLowerCase()}`) }),
    limits: { fileSize: 8 * 1024 * 1024, files: 1 },
    fileFilter: (_r, f, cb) => (ALLOWED.has(extname(f.originalname).toLowerCase()) && /^(image\/|application\/pdf)/.test(f.mimetype)
      ? cb(null, true) : cb(bad("file_type", "يُسمح بالصور و PDF فقط"))),
  });
}

/** What a file really is, read from its first bytes (a name or a browser-sent type can say anything). */
export async function sniff(path: string): Promise<string | null> {
  const fh = await open(path, "r");
  try {
    const b = Buffer.alloc(16); await fh.read(b, 0, 16, 0);
    const ascii = (s: number, e: number) => b.subarray(s, e).toString("latin1");
    if (b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff) return "image/jpeg";
    if (b.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))) return "image/png";
    if (ascii(0, 4) === "RIFF" && ascii(8, 12) === "WEBP") return "image/webp";
    if (ascii(0, 5) === "%PDF-") return "application/pdf";
    if (ascii(0, 4) === "RIFF" && ascii(8, 12) === "WAVE") return "audio/wav";
    if (ascii(0, 4) === "OggS") return "audio/ogg";
    if (ascii(0, 3) === "ID3" || (b[0] === 0xff && (b[1] & 0xe0) === 0xe0 && (b[1] & 0x06) !== 0)) return "audio/mpeg";
    if (b[0] === 0xff && (b[1] & 0xf6) === 0xf0) return "audio/aac";
    if (ascii(4, 8) === "ftyp" && /^(M4A |M4B |mp42|isom|dash)/.test(ascii(8, 12))) return "audio/mp4";
    return null;
  } finally { await fh.close(); }
}

const KIND_MIMES = { image: ["image/jpeg", "image/png", "image/webp"], pdf: ["application/pdf"], audio: ["audio/wav", "audio/ogg", "audio/mpeg", "audio/aac", "audio/mp4"] };
/**
 * Checks an uploaded file's real content. A file that is not one of the allowed kinds is deleted and refused; otherwise
 * req.file.mimetype is replaced by the detected type, so what is stored and later served never comes from the browser.
 */
export async function verifyUpload(file: Express.Multer.File | undefined, kinds: (keyof typeof KIND_MIMES)[], message = "نوع الملف غير مسموح") {
  if (!file) return;
  const real = await sniff(file.path).catch(() => null);
  if (!real || !kinds.some((k) => KIND_MIMES[k].includes(real))) {
    await unlink(file.path).catch(() => {});
    throw bad("file_type", message);
  }
  file.mimetype = real;
}

export const page = (req: Request, max = 100) => {
  const limit = Math.min(max, Math.max(1, Number(req.query.limit ?? 30)));
  const offset = Math.max(0, Number(req.query.offset ?? 0));
  return { limit, offset };
};
