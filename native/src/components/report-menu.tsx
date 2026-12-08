import { useState } from "react";
import { View } from "react-native";
import * as Haptics from "expo-haptics";
import { Ban, Flag, MoreHorizontal } from "lucide-react-native";
import { useI18n } from "@/lib/i18n";
import { radius, useTheme } from "@/lib/theme";
import { sendReport, useModeration, type ReportKind, type ReportReason } from "@/lib/moderation";
import { Sheet } from "@/components/ui/sheet";
import { Pressy } from "@/components/ui/pressy";
import { T } from "@/components/ui/text";
import { toast } from "@/components/ui/toast";

const REASONS: { id: ReportReason; ar: string; en: string }[] = [
  { id: "offensive", ar: "محتوى مسيء أو غير لائق", en: "Offensive or inappropriate" },
  { id: "spam", ar: "سبام أو احتيال", en: "Spam or scam" },
  { id: "copyright", ar: "ينتهك حقوق ملكية", en: "Copyright violation" },
  { id: "other", ar: "سبب آخر", en: "Something else" },
];

/**
 * "⋯" on anything another person published: report it (with a reason) or block its author.
 * Either way it leaves this screen straight away; the team gets the report and reviews it within 24 hours.
 */
export function ReportMenu({ kind, id, author, authorName, tone = "light", testID }: {
  kind: ReportKind; id: string; author?: string; authorName?: string | null; tone?: "light" | "glass"; testID?: string;
}) {
  const { c } = useTheme();
  const { isAr } = useI18n();
  const hide = useModeration((s) => s.hide);
  const block = useModeration((s) => s.block);
  const [open, setOpen] = useState(false);
  const [step, setStep] = useState<"menu" | "reason">("menu");
  const close = () => { setOpen(false); setStep("menu"); };

  const report = (reason: ReportReason, alsoBlock = false) => {
    close();
    hide(kind, id);
    if (alsoBlock && author) block(author, authorName ?? "");
    void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => undefined);
    toast.success(alsoBlock
      ? (isAr ? "تم الحظر — ما راح يظهرلك محتواه بعد" : "Blocked — you won't see their content anymore")
      : (isAr ? "وصلنا بلاغك، راح نراجعه خلال 24 ساعة" : "Thanks — we'll review it within 24 hours"));
    sendReport({ kind, id, author: authorName ?? undefined, reason, blocked: alsoBlock }).catch(() => undefined);
  };

  const row = (Icon: typeof Flag, label: string, onPress: () => void, danger = false, tid?: string) => (
    <Pressy testID={tid} onPress={onPress} style={{ flexDirection: "row", alignItems: "center", gap: 12, padding: 14, borderRadius: radius.lg, backgroundColor: c.surface, borderWidth: 1, borderColor: c.line }}>
      <Icon size={20} color={danger ? c.danger : c.ink} />
      <T v="label" style={{ flex: 1, color: danger ? c.danger : c.ink }}>{label}</T>
    </Pressy>
  );

  return (
    <>
      <Pressy testID={testID ?? `report-${kind}-${id}`} hitSlop={10} accessibilityLabel={isAr ? "خيارات: إبلاغ أو حظر" : "Options: report or block"}
        onPress={() => setOpen(true)}
        style={{ width: 30, height: 30, borderRadius: 15, alignItems: "center", justifyContent: "center", backgroundColor: tone === "glass" ? "rgba(255,255,255,0.9)" : "transparent" }}>
        <MoreHorizontal size={18} color={tone === "glass" ? "#0C1210" : c.mute} />
      </Pressy>
      <Sheet open={open} onClose={close} title={step === "menu" ? (isAr ? "خيارات" : "Options") : (isAr ? "شنو المشكلة؟" : "What's wrong?")}>
        {step === "menu" ? (
          <View style={{ gap: 10 }}>
            {row(Flag, isAr ? "إبلاغ عن هذا المحتوى" : "Report this content", () => setStep("reason"), false, "report-open")}
            {author ? row(Ban, isAr ? `حظر ${authorName || "صاحب المحتوى"}` : `Block ${authorName || "this person"}`, () => report("offensive", true), true, "report-block") : null}
            <T v="caption" color="mute">{isAr ? "المحتوى اللي تبلّغ عليه أو تحظر صاحبه يختفي من عندك فوراً، وفريق TPAC يراجع البلاغ خلال 24 ساعة ويحذف المخالف." : "Reported or blocked content disappears for you right away; the TPAC team reviews reports within 24 hours and removes anything that breaks the rules."}</T>
          </View>
        ) : (
          <View style={{ gap: 10 }}>
            {REASONS.map((r) => <View key={r.id}>{row(Flag, isAr ? r.ar : r.en, () => report(r.id), false, `report-reason-${r.id}`)}</View>)}
          </View>
        )}
      </Sheet>
    </>
  );
}
