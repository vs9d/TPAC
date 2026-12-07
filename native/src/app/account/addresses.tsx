import { useState } from "react";
import { Alert as RNAlert, FlatList, Platform, StyleSheet, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { MapPin, Pencil, Plus, Trash2 } from "lucide-react-native";
import { GOVERNORATES, governorateName } from "@site/iraq";
import { formatIraqiPhone } from "@site/phone";
import { getSupabase } from "@/lib/supabase";
import { rpc, form } from "@/lib/api";
import { useRequireUser } from "@/lib/require-user";
import { useI18n } from "@/lib/i18n";
import { useTheme, radius } from "@/lib/theme";
import { fieldError } from "@/lib/auth-errors";
import { Header } from "@/components/header";
import { T } from "@/components/ui/text";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { IconButton } from "@/components/ui/icon-button";
import { CheckRow, Select } from "@/components/ui/choice";
import { Sheet } from "@/components/ui/sheet";
import { Skeleton } from "@/components/ui/skeleton";
import { Empty } from "@/components/ui/empty";
import { toast } from "@/components/ui/toast";

interface Address { id: string; label: string | null; full_name: string; phone: string; governorate: string; city: string; address_line: string; notes: string | null; is_default: boolean }
type Draft = Omit<Address, "id" | "label" | "notes"> & { id?: string; label: string; notes: string };
const blank: Draft = { label: "", full_name: "", phone: "", governorate: "", city: "", address_line: "", notes: "", is_default: false };

/** Saved addresses (thetpac.com/account/addresses) — the same list checkout offers. */
export default function Addresses() {
  const insets = useSafeAreaInsets();
  const { c } = useTheme();
  const { t, locale, isAr } = useI18n();
  const me = useRequireUser();
  const qc = useQueryClient();
  const q = useQuery({
    queryKey: ["addresses", me?.id],
    enabled: !!me,
    refetchOnMount: "always",
    queryFn: async () => {
      const sb = await getSupabase();
      if (!sb) throw new Error("offline");
      const { data, error } = await sb.from("addresses").select("*").eq("user_id", me!.id).order("is_default", { ascending: false }).order("created_at", { ascending: false });
      if (error) throw error;
      return (data ?? []) as Address[];
    },
  });
  const [draft, setDraft] = useState<Draft | null>(null);
  const [fields, setFields] = useState<Record<string, string>>();
  const [busy, setBusy] = useState(false);

  const save = async () => {
    if (!draft) return;
    setBusy(true);
    setFields(undefined);
    try {
      const r = await rpc<{ ok: boolean; fields?: Record<string, string> }>("account.saveAddress", null, form({ ...draft, id: draft.id, is_default: draft.is_default ? "on" : undefined }));
      if (r.ok) {
        setDraft(null);
        toast.success(t.common.saved);
        await qc.invalidateQueries({ queryKey: ["addresses"] });
      } else setFields(r.fields ?? { full_name: "required" });
    } catch {
      toast.error(t.app.errorBody);
    } finally {
      setBusy(false);
    }
  };
  const remove = (a: Address) => {
    const go = async () => {
      await rpc("account.deleteAddress", a.id).catch(() => undefined);
      await qc.invalidateQueries({ queryKey: ["addresses"] });
    };
    const msg = isAr ? "تحذف هذا العنوان؟" : "Delete this address?";
    if (Platform.OS === "web") { if (globalThis.confirm?.(msg)) void go(); return; }
    RNAlert.alert(msg, a.label || a.address_line, [{ text: isAr ? "لا" : "No", style: "cancel" }, { text: isAr ? "احذف" : "Delete", style: "destructive", onPress: () => void go() }]);
  };
  const govs = GOVERNORATES.map((g) => ({ value: g.code as string, label: g[locale] }));
  const set = (k: keyof Draft) => (v: string) => setDraft((d) => (d ? { ...d, [k]: v } : d));

  return (
    <View style={{ flex: 1, backgroundColor: c.bg }}>
      <Header title={t.account.addresses} right={<IconButton icon={Plus} label={t.account.addAddress} onPress={() => { setFields(undefined); setDraft({ ...blank, full_name: me?.profile?.full_name ?? "", phone: formatIraqiPhone(me?.profile?.phone ?? ""), is_default: !q.data?.length }); }} testID="add-address" />} cart={false} />
      {q.isLoading ? (
        <View style={{ padding: 16, gap: 12 }}><Skeleton h={110} r={radius.lg} /><Skeleton h={110} r={radius.lg} /></View>
      ) : !q.data?.length ? (
        <Empty icon={MapPin} title={t.account.noAddresses} action={t.account.addAddress} onAction={() => setDraft({ ...blank, full_name: me?.profile?.full_name ?? "", phone: formatIraqiPhone(me?.profile?.phone ?? ""), is_default: true })} />
      ) : (
        <FlatList
          testID="addresses"
          data={q.data}
          keyExtractor={(a) => a.id}
          contentContainerStyle={{ padding: 16, gap: 12, paddingBottom: insets.bottom + 24 }}
          renderItem={({ item: a }) => (
            <View style={[s.card, { backgroundColor: c.surface, borderColor: a.is_default ? c.pine : c.line }]}>
              <View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
                <MapPin size={18} color={c.pine} />
                <T v="label" style={{ flex: 1 }}>{a.label || a.full_name}</T>
                {a.is_default ? <View style={[s.pill, { backgroundColor: c.pineSoft }]}><T v="caption" color="pine">{t.account.default}</T></View> : null}
              </View>
              <T v="small">{a.full_name} · <T v="small" style={{ writingDirection: "ltr" }}>{formatIraqiPhone(a.phone)}</T></T>
              <T v="small" color="mute">{governorateName(a.governorate, locale)} — {a.city}، {a.address_line}</T>
              <View style={{ flexDirection: "row", gap: 8, marginTop: 4 }}>
                <Button title={isAr ? "تعديل" : "Edit"} icon={Pencil} kind="soft" size="sm" onPress={() => { setFields(undefined); setDraft({ ...a, label: a.label ?? "", notes: a.notes ?? "", phone: formatIraqiPhone(a.phone) }); }} />
                <Button title={isAr ? "حذف" : "Delete"} icon={Trash2} kind="ghost" size="sm" onPress={() => remove(a)} />
              </View>
            </View>
          )}
        />
      )}
      <Sheet open={!!draft} onClose={() => setDraft(null)} title={draft?.id ? (isAr ? "تعديل العنوان" : "Edit address") : t.account.addAddress}
        footer={<Button testID="address-save" title={t.common.save} onPress={save} loading={busy} full size="lg" />}>
        {draft ? (
          <View style={{ gap: 12 }}>
            <Input label={t.account.label} value={draft.label} onChangeText={set("label")} maxLength={60} />
            <Input testID="a-name" label={t.checkout.fullName} value={draft.full_name} onChangeText={set("full_name")} error={fieldError(t, fields, "full_name")} />
            <Input testID="a-phone" label={t.checkout.phone} value={draft.phone} onChangeText={set("phone")} keyboardType="phone-pad" placeholder="07xx xxx xxxx" ltr error={fieldError(t, fields, "phone")} />
            <Select testID="a-gov" label={t.checkout.governorate} placeholder={t.checkout.selectGovernorate} value={draft.governorate} options={govs} onChange={set("governorate")} error={fieldError(t, fields, "governorate")} />
            <Input testID="a-city" label={t.checkout.city} value={draft.city} onChangeText={set("city")} error={fieldError(t, fields, "city")} />
            <Input testID="a-line" label={t.checkout.address} value={draft.address_line} onChangeText={set("address_line")} multiline error={fieldError(t, fields, "address_line")} />
            <Input label={`${t.checkout.instructions} (${t.common.optional})`} value={draft.notes} onChangeText={set("notes")} />
            <CheckRow on={draft.is_default} onToggle={() => setDraft((d) => (d ? { ...d, is_default: !d.is_default } : d))} title={t.account.makeDefault} />
          </View>
        ) : null}
      </Sheet>
    </View>
  );
}

const s = StyleSheet.create({
  card: { borderRadius: radius.lg, borderWidth: 1, padding: 14, gap: 6 },
  pill: { borderRadius: 999, paddingHorizontal: 10, paddingVertical: 3 },
});
