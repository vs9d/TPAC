import { useState } from "react";
import { KeyboardAvoidingView, Platform, RefreshControl, ScrollView, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useQuery } from "@tanstack/react-query";
import * as Haptics from "expo-haptics";
import { Banknote } from "lucide-react-native";
import { rpc } from "@/lib/api";
import { useRequireUser } from "@/lib/require-user";
import { useI18n } from "@/lib/i18n";
import { radius, useTheme } from "@/lib/theme";
import { formatDate, formatIQD } from "@/lib/format";
import { Header } from "@/components/header";
import { T } from "@/components/ui/text";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { Chip } from "@/components/ui/chip";
import { Skeleton } from "@/components/ui/skeleton";
import { ErrorState } from "@/components/state";
import { toast } from "@/components/ui/toast";
import { Stat, card } from "@/components/creators/bits";

interface W {
  balance: { pending: number; cleared_waiting: number; available: number; withdrawn: number; requested: number };
  hold_days: number; min_withdrawal: number; payout_methods: string[];
  withdrawals: { id: string; amount: number; method: string; status: string; created_at: string; admin_note: string | null }[];
}
const WD: Record<string, [string, string, "amber" | "pine" | "danger"]> = { requested: ["قيد المراجعة", "In review", "amber"], approved: ["موافق عليه — قيد التحويل", "Approved — transferring", "amber"], paid: ["تم التحويل ✓", "Paid ✓", "pine"], rejected: ["مرفوض", "Rejected", "danger"] };

/** Wallet (thetpac.com/creator-studio/wallet): balances worked out on the server, withdrawal requests, history. */
export default function Wallet() {
  const insets = useSafeAreaInsets();
  const { c } = useTheme();
  const { locale, isAr } = useI18n();
  const me = useRequireUser();
  const q = useQuery({ queryKey: ["studio-wallet", me?.id], enabled: !!me, refetchOnMount: "always", queryFn: () => rpc<W | null>("app.studio.wallet") });
  const [amount, setAmount] = useState("");
  const [method, setMethod] = useState("");
  const [account, setAccount] = useState("");
  const [busy, setBusy] = useState(false);
  const tr = (a: string, e: string) => (isAr ? a : e);
  const money = (n: number) => formatIQD(n, locale);
  const d = q.data;

  const submit = async () => {
    if (!d) return;
    const n = Math.round(Number(amount.replace(/[^\d]/g, "")) || 0);
    if (!n || !method || account.trim().length < 3) return toast.error(tr("تأكد من الخانات", "Check the fields"));
    setBusy(true);
    const r = await rpc<{ ok: boolean; error?: string }>("creators.requestWithdrawal", { amount: n, method, account: account.trim() }).catch(() => ({ ok: false, error: "generic" }));
    setBusy(false);
    if (!r.ok) return toast.error(r.error === "min" ? tr(`أقل مبلغ للسحب ${money(d.min_withdrawal)}`, `Minimum is ${money(d.min_withdrawal)}`) : r.error === "balance" ? tr("المبلغ أكثر من رصيدك المتاح", "More than your available balance") : tr("تأكد من الخانات", "Check the fields"));
    void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => undefined);
    toast.success(tr("وصل طلب السحب ✓ نراجعه ونحوّل لك", "Withdrawal requested ✓ we'll review and send it"));
    setAmount("");
    setAccount("");
    void q.refetch();
  };

  return (
    <View style={{ flex: 1, backgroundColor: c.bg }}>
      <Header title={tr("المحفظة", "Wallet")} cart={false} />
      {q.isLoading || !me ? (
        <View style={{ padding: 16, gap: 12 }}><Skeleton h={150} r={radius.xl} /><Skeleton h={220} r={radius.xl} /></View>
      ) : q.isError || !d ? (
        <ErrorState onRetry={() => void q.refetch()} />
      ) : (
        <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === "ios" ? "padding" : undefined}>
          <ScrollView testID="studio-wallet" keyboardShouldPersistTaps="handled" contentContainerStyle={{ padding: 16, gap: 14, paddingBottom: insets.bottom + 40 }} refreshControl={<RefreshControl refreshing={q.isRefetching} onRefresh={() => void q.refetch()} tintColor={c.pine} colors={[c.pine]} />}>
            <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 10 }}>
              <Stat tone="pine" label={tr("متاح للسحب", "Available")} value={money(d.balance.available)} />
              <Stat label={tr("معلّق (طلب ما اكتمل)", "Pending (order not complete)")} value={money(d.balance.pending)} />
              <Stat label={tr(`بفترة الإرجاع (${d.hold_days} أيام)`, `In return window (${d.hold_days} days)`)} value={money(d.balance.cleared_waiting)} />
              <Stat label={tr("تم سحبه", "Withdrawn")} value={money(d.balance.withdrawn)} note={d.balance.requested ? tr(`${money(d.balance.requested)} قيد السحب`, `${money(d.balance.requested)} requested`) : undefined} />
            </View>

            <View style={card(c)}>
              <T v="h3">{tr("سحب الأرباح", "Withdraw earnings")}</T>
              <T v="small" color="mute">{tr(`أقل مبلغ ${money(d.min_withdrawal)}. الإدارة تراجع الطلب وتحوّلك، ويوصلك إشعار.`, `Minimum ${money(d.min_withdrawal)}. Staff review and send it; you'll be notified.`)}</T>
              <Input testID="wd-amount" label={tr("المبلغ", "Amount")} ltr keyboardType="number-pad" value={amount} onChangeText={setAmount} placeholder={String(d.balance.available || d.min_withdrawal)} />
              <T v="label">{tr("طريقة الاستلام", "Payout method")}</T>
              <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 8 }}>
                {d.payout_methods.map((m) => <Chip key={m} label={m} active={method === m} onPress={() => setMethod(m)} />)}
              </View>
              <Input testID="wd-account" label={tr("رقم المحفظة / الحساب", "Wallet / account number")} ltr value={account} onChangeText={setAccount} />
              <Button testID="wd-submit" icon={Banknote} loading={busy} disabled={d.balance.available < d.min_withdrawal} title={tr("طلب سحب", "Request withdrawal")} onPress={() => void submit()} />
              {d.balance.available < d.min_withdrawal ? <T v="caption" color="mute">{tr(`تكدر تسحب لمن يوصل رصيدك المتاح ${money(d.min_withdrawal)}.`, `You can withdraw once your available balance reaches ${money(d.min_withdrawal)}.`)}</T> : null}
            </View>

            <View style={card(c)}>
              <T v="h3">{tr("سجل السحب", "Withdrawal history")}</T>
              {d.withdrawals.length === 0 ? <T v="small" color="mute">{tr("ماكو سحوبات بعد.", "No withdrawals yet.")}</T> : d.withdrawals.map((w) => {
                const st = WD[w.status] ?? WD.requested!;
                return (
                  <View key={w.id} style={{ borderTopWidth: 1, borderTopColor: c.line, paddingTop: 10, gap: 2 }}>
                    <View style={{ flexDirection: "row", justifyContent: "space-between", gap: 8 }}>
                      <T v="label">{money(w.amount)} · {w.method}</T>
                      <T v="caption" color={st[2] === "pine" ? "pine" : st[2] === "danger" ? "danger" : "amberDeep"}>{isAr ? st[0] : st[1]}</T>
                    </View>
                    <T v="caption" color="mute">{formatDate(w.created_at, locale)}</T>
                    {w.admin_note ? <T v="caption" color="mute">{w.admin_note}</T> : null}
                  </View>
                );
              })}
            </View>
          </ScrollView>
        </KeyboardAvoidingView>
      )}
    </View>
  );
}
