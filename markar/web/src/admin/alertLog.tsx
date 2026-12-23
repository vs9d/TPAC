import { dateTime, L } from "../shared/i18n";
import { Badge } from "../shared/ui";

/** Why an alert didn't go out: a known setting, or the message Telegram/Gmail answered with. */
export const alertReason = (r: string | null) => r === "event_off" ? L("هذا الحدث مطفي بإعدادات «إشعارات الإدارة»", "this event is off in «Staff alerts»")
  : r === "channel_off" ? L("تيليكرام مطفي بالإعدادات", "Telegram is off in settings")
  : r === "no_target" ? L("ماكو محادثة مضافة", "no chat added")
  : r === "no_key" ? L("ناقص TELEGRAM_BOT_TOKEN بـ Render", "TELEGRAM_BOT_TOKEN missing in Render") : r ?? "";

const ST: Record<string, [string, string, string]> = { sent: ["وصل", "Delivered", "success"], pending: ["نحاول مرة ثانية", "Retrying", "warning"],
  failed: ["ما وصل", "Failed", "danger"], skipped: ["ما انرسل", "Not sent", ""] };

export function AlertRow({ a }: { a: any }) {
  const [ar, en, tone] = ST[a.status] ?? [a.status, a.status, ""];
  return (
    <div className="list-row" style={{ padding: "8px 0" }}>
      <div className="grow" style={{ minWidth: 0 }}>
        <div className="small bold">{a.title}</div>
        <div className="xs muted">{a.channel === "telegram" ? L("تيليكرام", "Telegram") : L("إيميل", "Email")} · {dateTime(a.sent_at ?? a.created_at)}{a.attempts > 1 ? L(` · ${a.attempts} محاولات`, ` · ${a.attempts} tries`) : ""}</div>
        {a.reason && <div className="xs" style={{ color: a.status === "skipped" ? undefined : "var(--danger)" }}>{alertReason(a.reason)}</div>}
      </div>
      <Badge tone={tone as any}>{L(ar, en)}</Badge>
    </div>);
}
