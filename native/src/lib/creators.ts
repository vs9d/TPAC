import * as ImagePicker from "expo-image-picker";
import { rpc } from "./api";
import { getSupabase } from "./supabase";

/** Same labels and rules as thetpac.com (src/lib/creator-labels.ts). */
export const STATUS_LABEL: Record<string, [string, string, "bone" | "amber" | "pine" | "danger"]> = {
  draft: ["مسودة", "Draft", "bone"], pending: ["قيد المراجعة", "In review", "amber"], approved: ["منشور", "Published", "pine"],
  rejected: ["مرفوض", "Rejected", "danger"], changes_requested: ["مطلوب تعديل", "Changes requested", "amber"], hidden: ["مخفي", "Hidden", "bone"],
};
export const CREATOR_SOCIALS = [["instagram", "Instagram"], ["tiktok", "TikTok"], ["facebook", "Facebook"], ["behance", "Behance"], ["website", "Website"]] as const;
export const CATEGORIES: [string, string, string][] = [
  ["street", "ستريت", "Street"], ["art", "فني", "Art"], ["calligraphy", "خط عربي", "Calligraphy"], ["iraq", "عراقي", "Iraqi"], ["funny", "مضحك", "Funny"],
  ["sport", "رياضي", "Sport"], ["love", "حب ومناسبات", "Love & occasions"], ["minimal", "بسيط", "Minimal"], ["other", "أخرى", "Other"],
];
export const USERNAME_RE = /^[a-z0-9][a-z0-9_.]{2,29}$/;

export const CREATOR_ERR: Record<string, [string, string]> = {
  taken: ["اسم المستخدم محجوز — جرّب غيره", "That username is taken"],
  username: ["اسم المستخدم: حروف إنكليزية صغيرة وأرقام و _ . (٣ حروف أو أكثر)", "Username: lowercase letters, numbers, _ and . (3+ characters)"],
  email_taken: ["هذا الإيميل عنده حساب بـ TPAC — سجّل دخول بيه وكمّل", "This email already has a TPAC account — sign in and continue"],
  not_ready: ["خدمة المبدعين بعدها تتجهّز — جرّب بعد شوي", "Creators isn't ready yet — try again shortly"],
  weak_password: ["الرمز ضعيف — ٨ أحرف أو أكثر", "Password too weak — 8+ characters"],
  already: ["عندك طلب انضمام من قبل", "You've already applied"],
  email: ["اكتب إيميل صحيح — عليه توصلك إشعارات المبيعات والأرباح", "Enter a valid email — sales and earnings notices go there"],
  phone: ["رقم الهاتف غير صحيح", "Invalid phone number"],
  rate_limited: ["محاولات كثيرة — حاول بعد شوي", "Too many tries — try again shortly"],
  signup_busy: ["التسجيلات كثيرة هسه — جرّب بعد ساعة، أو سجّل دخول إذا عندك حساب", "Sign-ups are busy — try in an hour, or sign in"],
  min: ["المبلغ أقل من الحد الأدنى للسحب", "Below the minimum withdrawal"],
  balance: ["رصيدك القابل للسحب ما يكفي", "Not enough available balance"],
  open_request: ["عندك طلب سحب قيد المراجعة", "You already have a withdrawal in review"],
  not_found: ["ما لكينا الحساب", "Not found"],
  self: ["ما تكدر تدعو نفسك", "You can't invite yourself"],
  photos_failed: ["ما كدرنا نجهّز صور المنتج — جرّب مرة ثانية", "Couldn't make the product photos — try again"],
  upload_missing: ["الصورة ما وصلت — ارفعها مرة ثانية", "The image didn't arrive — upload it again"],
  hidden: ["هذا التصميم مخفي", "This design is hidden"],
  max: ["الإضافة أكثر من الحد المسموح", "Markup above the allowed maximum"],
  generic: ["صار خلل بسيط — جرّب مرة ثانية", "Something went wrong — try again"],
};
export const cErr = (code: string | undefined, isAr: boolean) => (CREATOR_ERR[code ?? ""] ?? CREATOR_ERR.generic!)[isAr ? 0 : 1];

export interface Picked { uri: string; type: "image/png" | "image/jpeg" | "image/webp"; size: number; width: number; height: number }

/** Choose a photo from the library (PNG kept as PNG so transparent artwork stays transparent). */
export async function pickImage(opts: { square?: boolean; aspect?: [number, number] } = {}): Promise<Picked | null> {
  const res = await ImagePicker.launchImageLibraryAsync({
    mediaTypes: ["images"], quality: 1, allowsEditing: !!opts.aspect, aspect: opts.aspect, exif: false,
  });
  if (res.canceled || !res.assets[0]) return null;
  const a = res.assets[0];
  const m = (a.mimeType ?? "").toLowerCase();
  const type = m.includes("png") || a.uri.toLowerCase().endsWith(".png") ? "image/png" : m.includes("webp") ? "image/webp" : "image/jpeg";
  return { uri: a.uri, type, size: a.fileSize ?? 0, width: a.width, height: a.height };
}

/**
 * Upload through a one-time signed URL that the website hands out only for the creator's own folder
 * (signCreatorUpload checks ownership). Returns the stored path and public URL.
 */
export async function uploadCreatorImage(kind: "avatar" | "cover" | "art", img: Picked, productId?: string): Promise<{ path: string; url: string }> {
  const body = await (await fetch(img.uri)).arrayBuffer();
  if (body.byteLength > 12 * 1024 * 1024) throw new Error("too_big");
  const ext = img.type === "image/png" ? "png" : img.type === "image/webp" ? "webp" : "jpg";
  const path = kind === "art" ? `products/${productId}/art/${uuid()}.${ext}` : undefined;
  const signed = await rpc<{ ok: boolean; path: string; token: string; url: string; error?: string }>("creators.signCreatorUpload", { kind, path, type: img.type, size: body.byteLength || img.size || 1 });
  if (!signed?.ok) throw new Error(signed?.error ?? "sign_failed");
  const sb = await getSupabase();
  if (!sb) throw new Error("offline");
  const { error } = await sb.storage.from("product-images").uploadToSignedUrl(signed.path, signed.token, body, { contentType: img.type, upsert: false });
  if (error) throw new Error("upload_failed");
  return { path: signed.path, url: signed.url };
}

function uuid() {
  const r = globalThis.crypto?.randomUUID?.();
  if (r) return r;
  return "xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx".replace(/[xy]/g, (ch) => {
    const n = (Math.random() * 16) | 0;
    return (ch === "x" ? n : (n & 0x3) | 0x8).toString(16);
  });
}

/** Earning per piece shown before publishing — the server computes the real one on save and at every sale. */
export const earningPerPiece = (markup: number, rule: { mode: "percent" | "fixed"; value: number }) =>
  rule.mode === "fixed" ? rule.value : Math.round((markup * Math.min(rule.value, 100)) / 100);
