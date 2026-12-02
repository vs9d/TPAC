"use client";
import { useMemo, useState } from "react";
import { Copy, MessageCircle } from "lucide-react";
import { toast } from "@/components/ui/toast";

type Speed = "standard" | "express" | "pickup";
type Key = "received" | "confirmed" | "printing" | "shipped" | "delivered" | "address" | "delay" | "cancelled";

export interface ComposeOrder {
  phone: string; name: string; number: string; status: string; method: Speed; total: string;
  paid: boolean; cod: boolean; address: string; trackUrl: string; daysMin: number; daysMax: number; lang: "ar" | "en";
}

/** The message that fits where the order is now. */
const forStatus = (s: string): Key =>
  s === "received" ? "received" : s === "confirmed" ? "confirmed" : s === "ready_to_ship" || s === "shipped" ? "shipped"
    : s === "delivered" ? "delivered" : s === "cancelled" ? "cancelled" : "printing";

const LABELS: Record<Key, [string, string]> = {
  received: ["استلمنا طلبك", "Order received"],
  confirmed: ["تأكيد الطلب", "Confirmed"],
  printing: ["قيد الطباعة", "Printing"],
  shipped: ["طلع للتوصيل", "Out for delivery"],
  delivered: ["وصل — شكراً", "Delivered — thanks"],
  address: ["تأكيد العنوان", "Confirm address"],
  delay: ["تأخير بسيط", "Small delay"],
  cancelled: ["إلغاء", "Cancelled"],
};

const addDays = (n: number) => { const d = new Date(); d.setDate(d.getDate() + n); return d.toISOString().slice(0, 10); };

/** "الخميس 3 كانون الأول" — the way people in Iraq say a date. */
function dayName(iso: string, lang: "ar" | "en") {
  const d = new Date(`${iso}T12:00:00`);
  if (Number.isNaN(d.getTime())) return "";
  const parts = new Intl.DateTimeFormat(lang === "ar" ? "ar-IQ-u-nu-latn" : "en-GB", { weekday: "long", day: "numeric", month: "long" }).formatToParts(d);
  const get = (t: string) => parts.find((p) => p.type === t)?.value ?? "";
  return `${get("weekday")} ${get("day")} ${get("month")}`;
}

function build(key: Key, o: ComposeOrder, speed: Speed, day: string, lang: "ar" | "en") {
  const ar = lang === "ar";
  const when = dayName(day, lang);
  const first = o.name.trim().split(/\s+/)[0] || o.name;
  const speedAr = speed === "express" ? "سريع ⚡" : speed === "pickup" ? "استلام من المحل" : "عادي";
  const speedEn = speed === "express" ? "express ⚡" : speed === "pickup" ? "pickup from the shop" : "standard";
  const arrive = ar ? (speed === "pickup" ? `يكون جاهز للاستلام يوم ${when}` : `يوصلك يوم ${when}`) : (speed === "pickup" ? `ready for pickup on ${when}` : `arriving on ${when}`);
  const money = o.paid ? (ar ? "المبلغ مدفوع ✅" : "Paid ✅") : o.cod ? (ar ? `المبلغ ${o.total} — الدفع عند الاستلام` : `Total ${o.total} — cash on delivery`) : "";
  const track = ar ? `تابع طلبك من هنا: ${o.trackUrl}` : `Track your order: ${o.trackUrl}`;
  const lines: Record<Key, string[]> = ar ? {
    received: [`مرحبا ${first} 👋`, `استلمنا طلبك رقم ${o.number} من TPAC ✅`, `التوصيل: ${speedAr} — ${arrive} إن شاء الله.`, money, track, "شكراً لثقتك بينا 🤍"],
    confirmed: [`مرحبا ${first} 👋`, `تم تأكيد طلبك رقم ${o.number} ✅ وبدينا نجهزه.`, `التوصيل: ${speedAr} — ${arrive} إن شاء الله.`, money, track],
    printing: [`مرحبا ${first} 👋`, `طلبك رقم ${o.number} هسه قيد الطباعة 🖨️ — ديتجهز خصيصاً إلك.`, `التوصيل: ${speedAr} — ${arrive} إن شاء الله.`, track],
    shipped: [`مرحبا ${first} 🚚`, speed === "pickup" ? `طلبك رقم ${o.number} جاهز، ${arrive}.` : `طلبك رقم ${o.number} طلع ويا المندوب، ${arrive} إن شاء الله.`, speed === "pickup" ? "" : "خلي تلفونك قريب منك حتى يتصل بيك المندوب 📞", money],
    delivered: [`مرحبا ${first} 🤍`, `إن شاء الله وصلك طلبك رقم ${o.number} وعجبك.`, "إذا تحب شاركنا رأيك أو صورة وانت لابسه — يفرحنا كلش 📸", "ننتظرك بطلبك الجاي 🙌"],
    address: [`مرحبا ${first} 👋`, `حتى نوصل طلبك رقم ${o.number} بدون تأخير، نريد نتأكد من العنوان:`, `📍 ${o.address}`, "إذا صحيح اكتبلنا «صحيح»، وإذا بيه تعديل اكتبلنا العنوان الكامل وأقرب نقطة دالة."],
    delay: [`مرحبا ${first} 👋`, `نعتذر منك، طلبك رقم ${o.number} راح يتأخر شوية حتى يطلع بأحسن جودة 🙏`, `الموعد الجديد: ${when}.`, "شكراً لصبرك 🤍"],
    cancelled: [`مرحبا ${first}`, `تم إلغاء طلبك رقم ${o.number}.`, "إذا صار شي غلط أو تحب تطلب من جديد، احنا بالخدمة 🤍"],
  } : {
    received: [`Hi ${first} 👋`, `We received your TPAC order ${o.number} ✅`, `Delivery: ${speedEn} — ${arrive}.`, money, track, "Thank you for trusting us 🤍"],
    confirmed: [`Hi ${first} 👋`, `Your order ${o.number} is confirmed ✅ and we've started on it.`, `Delivery: ${speedEn} — ${arrive}.`, money, track],
    printing: [`Hi ${first} 👋`, `Your order ${o.number} is being printed now 🖨️ — made just for you.`, `Delivery: ${speedEn} — ${arrive}.`, track],
    shipped: [`Hi ${first} 🚚`, speed === "pickup" ? `Your order ${o.number} is ready, ${arrive}.` : `Your order ${o.number} is out for delivery, ${arrive}.`, speed === "pickup" ? "" : "Please keep your phone close so the driver can reach you 📞", money],
    delivered: [`Hi ${first} 🤍`, `We hope your order ${o.number} arrived and you love it.`, "We'd love your feedback or a photo wearing it 📸", "See you on your next order 🙌"],
    address: [`Hi ${first} 👋`, `To deliver order ${o.number} without delay, please confirm your address:`, `📍 ${o.address}`, "Reply \"correct\", or send the full address with a nearby landmark."],
    delay: [`Hi ${first} 👋`, `Sorry — order ${o.number} needs a little more time so it comes out at its best 🙏`, `New date: ${when}.`, "Thank you for your patience 🤍"],
    cancelled: [`Hi ${first}`, `Your order ${o.number} has been cancelled.`, "If something went wrong or you'd like to order again, we're here 🤍"],
  };
  return lines[key].filter(Boolean).join("\n");
}

/** A ready-made WhatsApp message for the order's current status — edit if needed, one tap opens the customer's chat. */
export function WhatsAppCompose({ order, ui }: { order: ComposeOrder; ui: "ar" | "en" }) {
  const t = (a: string, e: string) => (ui === "ar" ? a : e);
  const [key, setKey] = useState<Key>(forStatus(order.status));
  const [speed, setSpeed] = useState<Speed>(order.method);
  const [day, setDay] = useState(() => addDays(order.method === "express" ? 1 : Math.max(1, order.daysMax)));
  const [lang, setLang] = useState<"ar" | "en">(order.lang);
  const generated = useMemo(() => build(key, order, speed, day, lang), [key, order, speed, day, lang]);
  const [edited, setEdited] = useState<{ base: string; text: string } | null>(null);
  // an edit sticks until the template, speed or day changes
  const text = edited && edited.base === generated ? edited.text : generated;
  const phone = order.phone.replace(/\D/g, "");
  const href = `https://wa.me/${phone}?text=${encodeURIComponent(text)}`;
  const needsDay = key !== "delivered" && key !== "address" && key !== "cancelled";

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap gap-2" role="radiogroup" aria-label={t("نوع الرسالة", "Message")}>
        {(Object.keys(LABELS) as Key[]).map((k) => (
          <button key={k} type="button" role="radio" aria-checked={key === k} onClick={() => setKey(k)}
            className={`min-h-10 rounded-full border px-3 text-sm font-semibold transition-colors ${key === k ? "border-ink bg-ink text-paper" : "border-line bg-paper hover:border-ink"}`}>
            {LABELS[k][ui === "ar" ? 0 : 1]}{forStatus(order.status) === k ? " •" : ""}
          </button>
        ))}
      </div>
      {needsDay && (
        <div className="grid grid-cols-2 gap-2">
          <label className="text-sm">
            <span className="mb-1 block text-mute">{t("التوصيل", "Delivery")}</span>
            <select value={speed} onChange={(e) => setSpeed(e.target.value as Speed)} className="h-11 w-full rounded-xl border border-line bg-paper px-3">
              <option value="standard">{t("عادي", "Standard")}</option>
              <option value="express">{t("سريع", "Express")}</option>
              <option value="pickup">{t("استلام من المحل", "Pickup")}</option>
            </select>
          </label>
          <label className="text-sm">
            <span className="mb-1 block text-mute">{key === "delay" ? t("الموعد الجديد", "New date") : t("يوصل يوم", "Arrives on")}</span>
            <input type="date" value={day} min={addDays(0)} onChange={(e) => setDay(e.target.value)} className="h-11 w-full rounded-xl border border-line bg-paper px-3" />
          </label>
        </div>
      )}
      <div className="block text-sm">
        <div className="mb-1 flex items-center justify-between gap-2">
          <span className="text-mute">{t("الرسالة (تكدر تعدلها)", "Message (editable)")}</span>
          <div className="flex overflow-hidden rounded-full border border-line text-xs font-semibold" role="radiogroup" aria-label={t("لغة الرسالة", "Message language")}>
            {(["ar", "en"] as const).map((l) => (
              <button key={l} type="button" role="radio" aria-checked={lang === l} onClick={() => setLang(l)} className={`min-h-9 px-3 ${lang === l ? "bg-ink text-paper" : "bg-paper"}`}>{l === "ar" ? "عربي" : "English"}</button>
            ))}
          </div>
        </div>
        <textarea value={text} onChange={(e) => setEdited({ base: generated, text: e.target.value })} rows={9} dir={lang === "ar" ? "rtl" : "ltr"}
          aria-label={t("الرسالة", "Message")} className="w-full rounded-xl border border-line bg-paper p-3 text-sm leading-relaxed" />
      </div>
      <div className="grid grid-cols-[1fr_auto] gap-2">
        <a href={href} target="_blank" rel="noopener noreferrer" className="btn h-12 gap-2 bg-[#25D366] font-bold text-white hover:bg-[#1ebe5a]">
          <MessageCircle className="size-5" /> {t("افتح واتساب الزبون", "Open customer's WhatsApp")}
        </a>
        <button type="button" aria-label={t("نسخ الرسالة", "Copy message")} className="btn btn-outline h-12 px-4"
          onClick={() => navigator.clipboard?.writeText(text).then(() => toast.success(t("انتسخت ✓", "Copied ✓")), () => undefined)}>
          <Copy className="size-4" />
        </button>
      </div>
      <p className="text-xs text-mute">{t("تنفتح محادثة الزبون والرسالة مكتوبة — بس اضغط إرسال بالواتساب.", "Opens the customer's chat with the message typed — just tap send.")}</p>
    </div>
  );
}
