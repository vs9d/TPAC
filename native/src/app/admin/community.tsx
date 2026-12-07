import { useState } from "react";
import { Linking, ScrollView, View } from "react-native";
import * as WebBrowser from "expo-web-browser";
import { Check, EyeOff, MessageCircle, X } from "lucide-react-native";
import { formatIraqiPhone } from "@site/phone";
import { useI18n } from "@/lib/i18n";
import { radius, useTheme } from "@/lib/theme";
import { formatDate, formatIQD } from "@/lib/format";
import { T } from "@/components/ui/text";
import { Img } from "@/components/ui/img";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { Pressy } from "@/components/ui/pressy";
import { Sheet } from "@/components/ui/sheet";
import { AdminPage, Card, EmptyList, Filters, Line, Row, useAdminAct, useSection } from "@/components/admin/kit";

interface Design {
  id: string; title: string; designer_name: string; designer_phone: string | null; garment_type: string; status: string; image_front: string | null;
  reward_per_sale: number; rewards_paid: number; created_at: string; front: string | null; back: string | null; sold: number;
}
const STATUS: Record<string, [string, string]> = { pending: ["بالانتظار", "Pending"], approved: ["منشورة", "Live"], rejected: ["مرفوضة", "Rejected"], hidden: ["مخفية", "Hidden"] };

/** Community designs (thetpac.com/admin/community): approve, reject, hide, designer reward per piece. */
export default function AdminCommunity() {
  const { c } = useTheme();
  const { isAr, locale } = useI18n();
  const tr = (a: string, e: string) => (isAr ? a : e);
  const [status, setStatus] = useState("pending");
  const q = useSection<Design[]>("community", { status });
  const { run, busy } = useAdminAct();
  const [reward, setReward] = useState<{ d: Design; per: string; paid: string } | null>(null);
  const mod = (d: Design, action: string) => run(`${d.id}-${action}`, "admin.community.moderateCommunityDesign", { id: d.id, action });
  return (
    <AdminPage title={tr("تصاميم المجتمع", "Community designs")} site="community" loading={q.isLoading} error={q.isError} onRefresh={() => void q.refetch()} refreshing={q.isRefetching} testID="admin-community">
      <View style={{ marginHorizontal: -16 }}>
        <Filters value={status} onChange={setStatus} options={Object.entries(STATUS).map(([k, l]) => ({ key: k, label: l[isAr ? 0 : 1] }))} />
      </View>
      {!(q.data ?? []).length ? <EmptyList text={tr("ماكو تصاميم هنا", "Nothing here")} /> : q.data!.map((d) => {
        const owed = d.sold * d.reward_per_sale - d.rewards_paid;
        return (
          <Card key={d.id} testID="admin-community-design" title={d.title}>
            <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 8 }}>
              {[d.front ?? d.image_front, d.back].filter((u): u is string => !!u).map((u) => (
                <Pressy key={u} onPress={() => void WebBrowser.openBrowserAsync(u).catch(() => undefined)}>
                  <Img src={u} contentFit="contain" style={{ width: 140, height: 140, borderRadius: radius.md, backgroundColor: c.bone }} />
                </Pressy>
              ))}
            </ScrollView>
            <Line k={tr("المصمم", "Designer")} v={d.designer_name} />
            <Line k={tr("القطعة", "Garment")} v={d.garment_type} />
            <Line k={tr("التاريخ", "Date")} v={formatDate(d.created_at, locale)} />
            {d.status === "approved" ? (
              <>
                <Line k={tr("انباع", "Sold")} v={tr(`${d.sold} قطعة`, `${d.sold} pcs`)} />
                <Line k={tr("مكافأة القطعة", "Per piece")} v={formatIQD(d.reward_per_sale, locale)} />
                <Line k={tr("الباقي له", "Owed")} v={formatIQD(Math.max(0, owed), locale)} bold />
              </>
            ) : null}
            <Row wrap>
              {d.designer_phone ? <Button size="sm" kind="soft" icon={MessageCircle} title={formatIraqiPhone(d.designer_phone)} onPress={() => void Linking.openURL(`https://wa.me/${d.designer_phone}`)} /> : null}
              {d.status !== "approved" ? <Button testID="admin-community-approve" size="sm" icon={Check} title={tr("انشر", "Publish")} loading={busy === `${d.id}-approve`} onPress={() => void mod(d, "approve")} /> : null}
              {d.status === "pending" ? <Button size="sm" kind="outline" icon={X} title={tr("رفض", "Reject")} loading={busy === `${d.id}-reject`} onPress={() => void mod(d, "reject")} /> : null}
              {d.status === "approved" ? <Button size="sm" kind="outline" icon={EyeOff} title={tr("إخفاء", "Hide")} loading={busy === `${d.id}-hide`} onPress={() => void mod(d, "hide")} /> : null}
              {d.status === "approved" ? <Button size="sm" kind="ghost" title={tr("المكافأة", "Reward")} onPress={() => setReward({ d, per: String(d.reward_per_sale), paid: String(d.rewards_paid) })} /> : null}
            </Row>
          </Card>
        );
      })}
      <Sheet open={!!reward} onClose={() => setReward(null)} title={reward?.d.title}
        footer={<Button title={tr("احفظ", "Save")} loading={busy === "reward"} disabled={!reward || !/^\d+$/.test(reward.per) || !/^\d+$/.test(reward.paid)}
          onPress={async () => { if (reward && (await run("reward", "admin.community.updateCommunityReward", { id: reward.d.id, reward_per_sale: reward.per, rewards_paid: reward.paid }))) setReward(null); }} />}>
        {reward ? (
          <View style={{ gap: 12 }}>
            <Input label={tr("مكافأة كل قطعة (د.ع)", "Reward per piece (IQD)")} value={reward.per} onChangeText={(t) => setReward({ ...reward, per: t.replace(/[^\d]/g, "").slice(0, 7) })} keyboardType="number-pad" ltr />
            <Input label={tr("مجموع اللي انطاله (د.ع)", "Total paid so far (IQD)")} value={reward.paid} onChangeText={(t) => setReward({ ...reward, paid: t.replace(/[^\d]/g, "").slice(0, 9) })} keyboardType="number-pad" ltr
              hint={tr(`المستحق الكلي: ${formatIQD(reward.d.sold * (Number(reward.per) || 0), locale)}`, `Earned in total: ${formatIQD(reward.d.sold * (Number(reward.per) || 0), locale)}`)} />
          </View>
        ) : null}
      </Sheet>
    </AdminPage>
  );
}
