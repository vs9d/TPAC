import { useEffect, useState } from "react";
import { View } from "react-native";
import { router } from "expo-router";
import { Minus, Plus } from "lucide-react-native";
import { useI18n, loc } from "@/lib/i18n";
import { useTheme } from "@/lib/theme";
import { T } from "@/components/ui/text";
import { Input } from "@/components/ui/input";
import { Chip } from "@/components/ui/chip";
import { Button } from "@/components/ui/button";
import { Pressy } from "@/components/ui/pressy";
import { Sheet } from "@/components/ui/sheet";
import { AdminPage, Card, EmptyList, Filters, Row, useAdminAct, useSection } from "@/components/admin/kit";

interface Item { id: string; sku: string; size_code: string; product: { id: string; name_ar: string; name_en: string }; color: { name_ar: string; name_en: string; hex: string } | null; inventory: { quantity: number; low_stock_threshold: number } }
const REASONS = [["restock", "وصل مخزون", "Restock"], ["adjustment", "تصحيح جرد", "Count fix"], ["return", "مرتجع", "Return"], ["damage", "تالف", "Damaged"]] as const;

/** Stock by SKU (thetpac.com/admin/inventory): low stock first, add or remove with a reason. */
export default function AdminInventory() {
  const { c } = useTheme();
  const { isAr, locale } = useI18n();
  const tr = (a: string, e: string) => (isAr ? a : e);
  const [text, setText] = useState("");
  const [q, setQ] = useState("");
  const [low, setLow] = useState<"low" | "all">("low");
  useEffect(() => { const h = setTimeout(() => setQ(text.trim()), 350); return () => clearTimeout(h); }, [text]);
  const data = useSection<{ items: Item[]; total: number }>("inventory", { q: q || undefined, low: low === "low" });
  const { run, busy } = useAdminAct();
  const [edit, setEdit] = useState<Item | null>(null);
  const [change, setChange] = useState(1);
  const [reason, setReason] = useState<(typeof REASONS)[number][0]>("restock");
  const [note, setNote] = useState("");
  const open = (it: Item) => { setEdit(it); setChange(1); setReason("restock"); setNote(""); };

  return (
    <AdminPage title={tr("المخزون", "Inventory")} site="inventory" loading={data.isLoading} error={data.isError} onRefresh={() => void data.refetch()} refreshing={data.isRefetching} testID="admin-inventory"
      contentStyle={{ paddingTop: 0 }}>
      <Input testID="admin-inventory-search" value={text} onChangeText={setText} placeholder="SKU" autoCapitalize="characters" ltr />
      <View style={{ marginHorizontal: -16 }}>
        <Filters value={low} onChange={setLow} options={[{ key: "low", label: tr("قليل (٥ أو أقل)", "Low (≤5)") }, { key: "all", label: tr("الكل", "All") }]} />
      </View>
      {(data.data?.items ?? []).length === 0 ? <EmptyList text={tr("كلشي متوفر 👌", "All stocked 👌")} /> : (data.data?.items ?? []).map((it) => (
        <Card key={it.id}>
          <Row>
            <Pressy style={{ flex: 1, gap: 2 }} onPress={() => router.push(`/admin/products/${it.product.id}`)}>
              <T v="label" numberOfLines={1}>{loc(it.product as never, "name", locale)}</T>
              <Row gap={6}>
                {it.color ? <View style={{ width: 12, height: 12, borderRadius: 6, backgroundColor: it.color.hex, borderWidth: 1, borderColor: c.line }} /> : null}
                <T v="caption" color="mute">{[it.color ? (isAr ? it.color.name_ar : it.color.name_en) : null, it.size_code, it.sku].filter(Boolean).join(" · ")}</T>
              </Row>
            </Pressy>
            <T v="title" style={{ color: it.inventory.quantity <= 0 ? c.danger : it.inventory.quantity <= it.inventory.low_stock_threshold ? c.amberDeep : c.ink }}>{it.inventory.quantity}</T>
            <Button size="sm" kind="soft" title={tr("عدّل", "Adjust")} onPress={() => open(it)} />
          </Row>
        </Card>
      ))}
      <Sheet open={!!edit} onClose={() => setEdit(null)} title={edit ? `${edit.sku} · ${edit.inventory.quantity}` : undefined}
        footer={<Button testID="admin-inventory-save" title={tr(`احفظ (${change > 0 ? "+" : ""}${change})`, `Save (${change > 0 ? "+" : ""}${change})`)} disabled={change === 0} loading={busy === "adj"}
          onPress={async () => { if (edit && (await run("adj", "admin.catalog.adjustInventory", { variant_id: edit.id, change, reason, note: note.trim() }, tr("انحفظ", "Saved")))) setEdit(null); }} />}>
        <Row gap={12}>
          <Pressy accessibilityLabel="-" onPress={() => setChange((n) => Math.max(-(edit?.inventory.quantity ?? 0), n - 1))} style={{ width: 52, height: 52, borderRadius: 26, borderWidth: 1, borderColor: c.line, alignItems: "center", justifyContent: "center" }}><Minus size={20} color={c.ink} /></Pressy>
          <View style={{ flex: 1 }}><Input value={String(change)} onChangeText={(t) => setChange(Math.max(-(edit?.inventory.quantity ?? 0), Number(t.replace(/[^\d-]/g, "")) || 0))} keyboardType="numbers-and-punctuation" ltr style={{ textAlign: "center" }} /></View>
          <Pressy accessibilityLabel="+" onPress={() => setChange((n) => n + 1)} style={{ width: 52, height: 52, borderRadius: 26, borderWidth: 1, borderColor: c.line, alignItems: "center", justifyContent: "center" }}><Plus size={20} color={c.ink} /></Pressy>
        </Row>
        <T v="small" color="mute">{tr(`يصير: ${(edit?.inventory.quantity ?? 0) + change}`, `Becomes: ${(edit?.inventory.quantity ?? 0) + change}`)}</T>
        <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 8 }}>
          {REASONS.map(([k, ar, en]) => <Chip key={k} label={isAr ? ar : en} active={reason === k} onPress={() => setReason(k)} />)}
        </View>
        <Input label={tr("ملاحظة (اختياري)", "Note (optional)")} value={note} onChangeText={setNote} maxLength={500} />
      </Sheet>
    </AdminPage>
  );
}
