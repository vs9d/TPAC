import { StyleSheet, View } from "react-native";
import { Check, X } from "lucide-react-native";
import { ORDER_FLOW, statusRank, type OrderStatus } from "@site/order-status";
import { useI18n } from "@/lib/i18n";
import { useTheme } from "@/lib/theme";
import { formatDate } from "@/lib/format";
import { T } from "@/components/ui/text";

/** The order's progress, like the website's StatusTimeline. */
export function StatusTimeline({ status, history }: { status: OrderStatus; history: { status: string; at: string }[] }) {
  const { c } = useTheme();
  const { t, locale } = useI18n();
  const at = new Map(history.map((h) => [h.status, h.at]));
  if (status === "cancelled") {
    return (
      <View style={[s.cancel, { backgroundColor: c.dangerSoft }]}>
        <X size={20} color={c.danger} />
        <T v="label" color="danger">{t.status.cancelled}</T>
        {at.get("cancelled") ? <T v="caption" color="danger">{formatDate(at.get("cancelled")!, locale, true)}</T> : null}
      </View>
    );
  }
  const current = statusRank(status);
  return (
    <View>
      {ORDER_FLOW.map((st, i) => {
        const done = statusRank(st) <= current;
        const next = ORDER_FLOW[i + 1];
        return (
          <View key={st} style={s.row}>
            {next ? <View style={[s.line, { backgroundColor: statusRank(next) <= current ? c.ink : c.line }]} /> : null}
            <View style={[s.dot, { borderColor: done ? c.ink : c.line, backgroundColor: done ? c.ink : c.surface }, st === status && { shadowColor: c.amber, shadowOpacity: 0.9, shadowRadius: 6, shadowOffset: { width: 0, height: 0 }, elevation: 4 }]}>
              {done ? <Check size={13} color={c.bg} strokeWidth={3} /> : null}
            </View>
            <View style={{ flex: 1, paddingBottom: next ? 18 : 0 }}>
              <T v={done ? "label" : "small"} color={done ? "ink" : "mute"}>{t.status[st]}</T>
              {at.get(st) ? <T v="caption" color="mute">{formatDate(at.get(st)!, locale, true)}</T> : null}
            </View>
          </View>
        );
      })}
    </View>
  );
}

const s = StyleSheet.create({
  cancel: { flexDirection: "row", alignItems: "center", gap: 10, padding: 14, borderRadius: 14, flexWrap: "wrap" },
  row: { flexDirection: "row", gap: 14 },
  line: { position: "absolute", start: 11, top: 24, bottom: 0, width: 2 },
  dot: { width: 24, height: 24, borderRadius: 12, borderWidth: 2, alignItems: "center", justifyContent: "center" },
});
