"use client";
import { useState, useTransition } from "react";
import { Loader2, Trash2 } from "lucide-react";
import { deleteAccount } from "@/lib/actions/account";
import { useI18n } from "@/components/i18n-provider";
import { toast } from "@/components/ui/toast";

/** "Delete my account": explains what goes and what stays, then asks to type a word to confirm. */
export function DeleteAccount() {
  const { locale } = useI18n();
  const ar = locale === "ar";
  const t = (a: string, e: string) => (ar ? a : e);
  const [open, setOpen] = useState(false);
  const [word, setWord] = useState("");
  const [reason, setReason] = useState("");
  const [requested, setRequested] = useState(false);
  const [pending, start] = useTransition();
  const target = ar ? "احذف" : "DELETE";
  const ready = word.trim().toLowerCase() === target.toLowerCase();

  const run = () => start(async () => {
    const r = await deleteAccount({ confirm: word, reason });
    if (r.ok && r.mode === "deleted") {
      toast.success(t("انحذف حسابك. نتمنى نشوفك مرة ثانية 🤍", "Your account was deleted. Hope to see you again 🤍"));
      window.location.assign(`/${locale}`);
      return;
    }
    if (r.ok) return setRequested(true);
    toast.error(r.error === "confirm" ? t(`اكتب «${target}» حتى نتأكد`, `Type “${target}” to confirm`) : r.error === "rate_limited" ? t("محاولات كثيرة — جرّب بعد شوية", "Too many tries — try again later") : t("ما قدرنا نحذفه — جرّب مرة ثانية أو راسلنا", "Couldn't delete it — try again or contact us"));
  });

  if (requested) {
    return (
      <div className="rounded-2xl border border-line bg-bone p-4 text-sm" role="status" data-delete-requested>
        <p className="font-bold">{t("وصلنا طلب حذف حسابك ✓", "We got your request to delete your account ✓")}</p>
        <p className="mt-1 text-mute">{t("لأن عندك أرباح أو سجلات بالمتجر، نسوّيها أولاً ونحذف الحساب خلال 7 أيام، ونبلغك بالإيميل.", "Because your account has earnings or records, we settle them first and delete it within 7 days. We'll email you.")}</p>
      </div>
    );
  }

  return (
    <div className="space-y-3">
      {!open ? (
        <button type="button" onClick={() => setOpen(true)} className="btn btn-outline h-11 gap-2 border-danger/40 text-danger hover:border-danger">
          <Trash2 className="size-4" aria-hidden /> {t("حذف حسابي", "Delete my account")}
        </button>
      ) : (
        <div className="space-y-3 rounded-2xl border border-danger/30 p-4" data-delete-account>
          <p className="text-sm font-bold">{t("متأكد تريد تحذف حسابك؟", "Delete your account?")}</p>
          <ul className="list-disc space-y-1 ps-5 text-sm text-mute">
            <li>{t("تنحذف معلوماتك وعناوينك والمفضلة ونقاط TPAC Club وإشعارات الموبايل — وما ترجع.", "Your details, addresses, favourites, TPAC Club points and phone notifications are removed — for good.")}</li>
            <li>{t("طلباتك اللي سويتها تكمل عادي وتوصلك، وتقدر تتابعها برقم الطلب.", "Orders you already placed still arrive, and you can track them by order number.")}</li>
          </ul>
          <div>
            <label htmlFor="del-reason" className="label">{t("ليش؟ (اختياري — يساعدنا نتحسّن)", "Why? (optional — helps us improve)")}</label>
            <textarea id="del-reason" value={reason} onChange={(e) => setReason(e.target.value)} maxLength={500} rows={2} className="field" />
          </div>
          <div>
            <label htmlFor="del-word" className="label">{t(`للتأكيد اكتب «${target}»`, `To confirm, type “${target}”`)}</label>
            <input id="del-word" value={word} onChange={(e) => setWord(e.target.value)} autoComplete="off" autoCapitalize="none" className="field" />
          </div>
          <div className="flex flex-wrap gap-2">
            <button type="button" onClick={run} disabled={!ready || pending} className="btn h-11 gap-2 bg-danger text-white disabled:opacity-50">
              {pending ? <Loader2 className="size-4 animate-spin" /> : <Trash2 className="size-4" aria-hidden />} {t("احذف حسابي نهائياً", "Delete my account for good")}
            </button>
            <button type="button" onClick={() => { setOpen(false); setWord(""); }} className="btn btn-outline h-11">{t("لا، رجوع", "No, go back")}</button>
          </div>
        </div>
      )}
    </div>
  );
}
