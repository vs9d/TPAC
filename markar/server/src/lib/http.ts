import type { NextFunction, Request, Response } from "express";
import multer from "multer";
import { mkdirSync } from "node:fs";
import { extname, join } from "node:path";
import { randomUUID } from "node:crypto";
import { config } from "../config.js";
import { AppError, bad } from "./errors.js";

export function errorHandler(err: any, _req: Request, res: Response, _next: NextFunction) {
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

export const page = (req: Request, max = 100) => {
  const limit = Math.min(max, Math.max(1, Number(req.query.limit ?? 30)));
  const offset = Math.max(0, Number(req.query.offset ?? 0));
  return { limit, offset };
};
