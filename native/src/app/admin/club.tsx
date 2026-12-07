import { useState } from "react";
import { View } from "react-native";
import { router } from "expo-router";
import { Gift } from "lucide-react-native";
import { formatIraqiPhone } from "@site/phone";
import { useI18n } from "@/lib/i18n";
import { radius, useTheme } from "@/lib/theme";
import { formatDate } from "@/lib/format";
import { T } from "@/components/ui/text";
import { Input } from "@/components/ui/input";
import { Chip } from "@/components/ui/chip";
import { Button } from "@/components/ui/button";
import { Pressy } from "@/components/ui/pressy";
import { AdminPage, Card, Row, useAdminAct, useSection } from "@/components/admin/kit";

interface Club {
  members: number; issued: number; redeemed: number;
  top: { id: string; points: number; name: string | null; phone: string | null }[];
  recent: { id: string; user_id: string; kind: string; points: number; order_number: string | null; coupon_code: string | null; note: string | null; created_at: string; name: string | null }[];
}
const KIND: Record<string, [string, string]> = { earn: ["شراء", "Purchase"], redeem: ["استبدال", "Redeemed"], adjust: ["تعديل", "Adjusted"], bonus: ["هدية", "Bonus"], reverse: ["إلغاء", "Reversed"] };

/** TPAC Club (thetpac.com/admin/club, admin only): totals, top members, latest activity, gift or remove points. */
export default function AdminClub() {
  const { c } = useTheme();
  const { isAr, locale } = useI18n();
  const tr = (a: string, e: string) => (isAr ? a : e);
  const q = useSection<Club>("club");
  const d = q.data;
  const { run, busy } = useAdminAct();
  const [who, setWho] = useState("");
  const [points, setPoints] = useState("");
  const [sign, setSign] = useState<1 | -1>(1);
  const [note, setNote] = useState("");
  const n = Number(points) || 0;
  return (
    <AdminPage adminOnly title={tr("نادي TPAC", "TPAC Club")} site="club" loading={q.isLoading} error={q.isError} onRefresh={() => void q.refetch()} refreshing={q.isRefetching} testID="admin-club">
      {d ? (
        <>
          <Row gap={8}>
            {[[tr("أعضاء عدهم نقاط", "Members with points"), d.members], [tr("نقاط انطت", "Points issued"), d.issued], [tr("انصرفت", "Redeemed"), d.redeemed]].map(([k, v]) => (
              <View key={String(k)} style={{ flex: 1, padding: 12, borderRadius: radius.lg, backgroundColor: c.surface, borderWidth: 1, borderColor: c.line, gap: 2 }}>
                <T v="caption" color="mute" numberOfLines={2}>{k}</T>
                <T v="title">{Number(v).toLocaleString(isAr ? "ar-IQ" : "en-US")}</T>
              </View>
            ))}
          </Row>

          <Card title={tr("هدية أو خصم نقاط", "Gift or remove points")}>
            <Input testID="admin-club-who" label={tr("رقم الزبون أو إيميله", "Customer phone or email")} value={who} onChangeText={setWho} autoCapitalize="none" ltr />
            <Row wrap>
              <Chip label={tr("+ إضافة", "+ Add")} active={sign === 1} onPress={() => setSign(1)} />
              <Chip label={tr("− خصم", "− Remove")} active={sign === -1} onPress={() => setSign(-1)} />
            </Row>
            <Input label={tr("عدد النقاط", "Points")} value={points} onChangeText={(t) => setPoints(t.replace(/[^\d]/g, "").slice(0, 7))} keyboardType="number-pad" ltr />
            <Input label={tr("السبب (يوصل للزبون)", "Reason (the customer sees it)")} value={note} onChangeText={setNote} maxLength={300} />
            <Button testID="admin-club-adjust" icon={Gift} title={tr(`احفظ (${sign > 0 ? "+" : "−"}${n})`, `Save (${sign > 0 ? "+" : "−"}${n})`)} loading={busy === "adj"} disabled={!who.trim() || !n || note.trim().length < 2}
              onPress={async () => { if (await run("adj", "admin.club.adjustClubPoints", { who: who.trim(), points: String(sign * n), note: note.trim() })) { setPoints(""); setNote(""); } }} />
          </Card>

          <Card title={tr("أكثر الأعضاء نقاط", "Top members")}>
            {d.top.map((m, i) => (
              <Pressy key={m.id} onPress={() => router.push(`/admin/customers/${m.id}`)} style={{ flexDirection: "row", alignItems: "center", gap: 10, minHeight: 44 }}>
                <T v="caption" color="mute" style={{ width: 20 }}>{i + 1}</T>
                <View style={{ flex: 1 }}>
                  <T v="label" numberOfLines={1}>{m.name || "—"}</T>
                  {m.phone ? <T v="caption" color="mute">{formatIraqiPhone(m.phone)}</T> : null}
                </View>
                <T v="label">{m.points}</T>
              </Pressy>
            ))}
          </Card>

          <Card title={tr("آخر الحركات", "Latest activity")}>
            {d.recent.map((r) => (
              <View key={r.id} style={{ flexDirection: "row", gap: 10, alignItems: "center", paddingVertical: 6, borderTopWidth: 1, borderColor: c.line }}>
                <View style={{ flex: 1, gap: 2 }}>
                  <T v="small">{r.name || "—"} · {KIND[r.kind]?.[isAr ? 0 : 1] ?? r.kind}{r.order_number ? ` #${r.order_number}` : ""}</T>
                  {r.note ? <T v="caption" color="mute" numberOfLines={2}>{r.note}</T> : null}
                  <T v="caption" color="mute">{formatDate(r.created_at, locale, true)}</T>
                </View>
                <T v="label" style={{ color: r.points >= 0 ? c.pine : c.danger }}>{r.points > 0 ? "+" : ""}{r.points}</T>
              </View>
            ))}
          </Card>
        </>
      ) : null}
    </AdminPage>
  );
}
