import { useState } from "react";
import { View } from "react-native";
import * as Clipboard from "expo-clipboard";
import * as FileSystem from "expo-file-system/legacy";
import * as Sharing from "expo-sharing";
import { AlertTriangle, Check, ClipboardList, Copy, FileSpreadsheet } from "lucide-react-native";
import { BARQ_FIELDS, barqInfo, type BarqItem, type BarqOrder } from "@site/barq";
import { rpc } from "@/lib/api";
import { useI18n } from "@/lib/i18n";
import { radius, useTheme } from "@/lib/theme";
import { T } from "@/components/ui/text";
import { Button } from "@/components/ui/button";
import { Pressy } from "@/components/ui/pressy";
import { toast } from "@/components/ui/toast";

/** Al-Barq receipt: the fields in the order of their "إضافة طلب" form, each with a copy button. */
export function BarqCard({ order, items }: { order: BarqOrder; items: BarqItem[] }) {
  const { c } = useTheme();
  const { isAr } = useI18n();
  const tr = (a: string, e: string) => (isAr ? a : e);
  const { row, area } = barqInfo(order, items);
  const [done, setDone] = useState<string | null>(null);
  const copy = async (key: string, text: string) => {
    await Clipboard.setStringAsync(text);
    setDone(key);
    setTimeout(() => setDone((d) => (d === key ? null : d)), 1400);
  };
  return (
    <View style={{ gap: 8 }} testID="admin-barq">
      {BARQ_FIELDS.map((f) => {
        const v = row[f.key];
        const on = done === f.key;
        return (
          <View key={f.key} style={{ gap: 8, paddingVertical: 8, paddingHorizontal: 12, borderRadius: radius.md, borderWidth: 1, borderColor: c.line, backgroundColor: c.bg }}>
          <View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
            <View style={{ flex: 1, gap: 2 }}>
              <T v="caption" color="mute">{isAr ? f.ar : f.en}{f.required ? " *" : ""}</T>
              <T v="label" selectable style={f.key === "phone" || f.key === "total" || f.key === "quantity" ? { writingDirection: "ltr", textAlign: isAr ? "right" : "left" } : undefined}>{v || "—"}</T>
            </View>
            {v ? (
              <Pressy testID={`barq-copy-${f.key}`} accessibilityLabel={`${tr("نسخ", "Copy")} ${isAr ? f.ar : f.en}`} onPress={() => void copy(f.key, v)}
                style={{ width: 44, height: 44, borderRadius: 22, alignItems: "center", justifyContent: "center", backgroundColor: on ? c.pine : c.bone }}>
                {on ? <Check size={18} color="#fff" /> : <Copy size={18} color={c.ink} />}
              </Pressy>
            ) : null}
          </View>
          {f.key === "area" && v && !area.matched ? (
            <View testID="barq-area-warning" style={{ gap: 6, padding: 8, borderRadius: radius.sm, backgroundColor: c.bone }}>
              <View style={{ flexDirection: "row", alignItems: "center", gap: 6 }}>
                <AlertTriangle size={14} color={c.ink} />
                <T v="caption" style={{ fontWeight: "700" }}>{tr("هالمنطقة مو بقائمة البرق، اختار الأقرب:", "Not in Al-Barq's list — pick the closest:")}</T>
              </View>
              {area.suggestions.length ? (
                <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 6 }}>
                  {area.suggestions.map((s) => (
                    <Pressy key={s} accessibilityLabel={`${tr("نسخ", "Copy")} ${s}`} onPress={() => void copy(`area:${s}`, s)}
                      style={{ minHeight: 36, justifyContent: "center", paddingHorizontal: 12, borderRadius: 18, borderWidth: 1, borderColor: c.line, backgroundColor: done === `area:${s}` ? c.pine : c.bg }}>
                      <T v="caption" style={{ fontWeight: "700", color: done === `area:${s}` ? "#fff" : c.ink }}>{s}</T>
                    </Pressy>
                  ))}
                </View>
              ) : null}
            </View>
          ) : null}
          </View>
        );
      })}
      <Button kind="outline" size="sm" icon={done === "all" ? Check : ClipboardList} title={tr("نسخ الكل كنص", "Copy all as text")}
        onPress={() => void copy("all", BARQ_FIELDS.map((f) => `${f.ar}: ${row[f.key]}`).join("\n"))} />
      <T v="caption" color="mute">{tr("«ملاحظات الطلب» بالبرق قائمة، اختار الأقرب. السعر هو اللي يستلمه المندوب (صفر إذا مدفوع).", "Al-Barq's “notes” is a list — pick the closest. The price is what the courier collects (0 if paid online).")}</T>
    </View>
  );
}

/** Builds the Al-Barq Excel sheet on the server and opens the share sheet (save to Files, WhatsApp, Al-Barq…). */
export function useBarqExcel() {
  const { isAr } = useI18n();
  const [busy, setBusy] = useState(false);
  const share = async (params: { status?: string; ids?: string[] }) => {
    setBusy(true);
    try {
      const r = await rpc<{ name: string; count: number; base64: string } | null>("app.admin.barqExport", params);
      if (!r) throw new Error("denied");
      if (!r.count) { toast.error(isAr ? "ماكو طلبات بهالحالة" : "No orders in this status"); return; }
      const uri = `${FileSystem.cacheDirectory}${r.name}`;
      await FileSystem.writeAsStringAsync(uri, r.base64, { encoding: FileSystem.EncodingType.Base64 });
      if (!(await Sharing.isAvailableAsync())) { toast.error(isAr ? "المشاركة مو متوفرة" : "Sharing isn't available"); return; }
      await Sharing.shareAsync(uri, { mimeType: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet", dialogTitle: isAr ? `البرق — ${r.count} طلب` : `Al-Barq — ${r.count} orders`, UTI: "org.openxmlformats.spreadsheetml.sheet" });
    } catch {
      toast.error(isAr ? "ما طلع الملف، جرّب مرة ثانية" : "Couldn't make the file, try again");
    } finally {
      setBusy(false);
    }
  };
  return { share, busy, icon: FileSpreadsheet };
}
