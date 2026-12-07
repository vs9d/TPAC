import { useEffect, useMemo, useState } from "react";
import { ScrollView, Switch, View } from "react-native";
import { router, useLocalSearchParams } from "expo-router";
import { Copy, ExternalLink, Save, Trash2 } from "lucide-react-native";
import { openSiteAdmin } from "@/lib/admin";
import { useI18n, loc } from "@/lib/i18n";
import { radius, useTheme } from "@/lib/theme";
import { formatIQD } from "@/lib/format";
import { T } from "@/components/ui/text";
import { Img } from "@/components/ui/img";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { Sheet } from "@/components/ui/sheet";
import { AdminPage, Card, Row, useAdminAct, useSection } from "@/components/admin/kit";

interface Variant { id: string; sku: string; size: string; color: { id: string; name_ar: string; name_en: string; hex: string } | null; price: number | null; active: boolean; qty: number; low: number }
interface Detail {
  product: { id: string; slug: string; name_ar: string; name_en: string; base_price: number; compare_at_price: number | null; is_published: boolean; is_featured: boolean; is_new_arrival: boolean; is_limited: boolean; sales_count: number };
  images: { id: string; url: string; sort_order: number }[];
  variants: Variant[];
}

/** One product on the phone: show or hide, featured/new, price, and the whole stock grid. Full editing stays on the website. */
export default function AdminProduct() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { c } = useTheme();
  const { isAr, locale } = useI18n();
  const tr = (a: string, e: string) => (isAr ? a : e);
  const q = useSection<Detail>("product", { id });
  const d = q.data;
  const { run, busy } = useAdminAct();
  const [price, setPrice] = useState("");
  const [stock, setStock] = useState<Record<string, string>>({});
  const [del, setDel] = useState(false);
  useEffect(() => {
    if (!d) return;
    setPrice(String(d.product.base_price));
    setStock(Object.fromEntries(d.variants.map((v) => [v.id, String(v.qty)])));
  }, [d]);
  const changed = useMemo(() => (d ? d.variants.filter((v) => stock[v.id] !== undefined && stock[v.id] !== String(v.qty)) : []), [d, stock]);
  const byColor = useMemo(() => {
    const m = new Map<string, { color: Variant["color"]; list: Variant[] }>();
    for (const v of d?.variants ?? []) {
      const k = v.color?.id ?? "-";
      m.set(k, { color: v.color, list: [...(m.get(k)?.list ?? []), v] });
    }
    return [...m.values()];
  }, [d]);

  const p = d?.product;
  const op = (key: string, opName: string, value?: string, done?: string) => run(key, "admin.products.bulkProducts", { ids: [id], op: opName, ...(value !== undefined ? { value } : {}) }, done);
  const priceOk = /^\d{1,9}$/.test(price.trim());

  return (
    <AdminPage title={p ? loc(p as never, "name", locale) : tr("المنتج", "Product")} site={`products/${id}`} loading={q.isLoading} error={q.isError || (q.isFetched && !d)} onRefresh={() => void q.refetch()} refreshing={q.isRefetching} testID="admin-product">
      {p && d ? (
        <>
          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 8 }}>
            {d.images.map((im) => <Img key={im.id} src={im.url} style={{ width: 110, height: 132, borderRadius: radius.md }} />)}
          </ScrollView>

          <Card title={tr("الظهور", "Visibility")}>
            {([
              ["is_published", tr("منشور بالمتجر", "Published in the store"), p.is_published, ["publish", "hide"]],
              ["is_featured", tr("مميز بالرئيسية", "Featured on home"), p.is_featured, ["feature", "unfeature"]],
              ["is_new_arrival", tr("وصل حديثاً", "New arrival"), p.is_new_arrival, ["new_on", "new_off"]],
            ] as const).map(([k, label, on, [yes, no]]) => (
              <Row key={k}>
                <T style={{ flex: 1 }}>{label}</T>
                <Switch testID={`admin-product-${k}`} value={on} disabled={busy === k} onValueChange={(v) => void op(k, v ? yes : no)} trackColor={{ true: c.pine, false: c.stone }} />
              </Row>
            ))}
            {p.is_published ? <Button size="sm" kind="ghost" icon={ExternalLink} title={tr("شوفه بالمتجر", "View in store")} onPress={() => router.push(`/product/${p.slug}`)} /> : null}
          </Card>

          <Card title={tr("السعر", "Price")}>
            <Row>
              <View style={{ flex: 1 }}><Input testID="admin-product-price" value={price} onChangeText={(t) => setPrice(t.replace(/[^\d]/g, ""))} keyboardType="number-pad" ltr hint={priceOk ? formatIQD(Number(price), locale) : undefined} /></View>
              <Button testID="admin-product-price-save" size="sm" icon={Save} title={tr("احفظ", "Save")} disabled={!priceOk || price === String(p.base_price)} loading={busy === "price"}
                onPress={() => void op("price", "price_set", price.trim(), tr("انحفظ السعر", "Price saved"))} />
            </Row>
            <T v="caption" color="mute">{tr(`انباع ${p.sales_count} قطعة`, `${p.sales_count} sold`)}</T>
          </Card>

          <Card title={tr("المخزون", "Stock")} right={changed.length ? <T v="caption" style={{ color: c.amberDeep }}>{tr(`${changed.length} تغيير`, `${changed.length} changes`)}</T> : undefined}>
            {byColor.map((g) => (
              <View key={g.color?.id ?? "-"} style={{ gap: 8 }}>
                <Row>
                  <View style={{ width: 14, height: 14, borderRadius: 7, backgroundColor: g.color?.hex ?? c.bone, borderWidth: 1, borderColor: c.line }} />
                  <T v="label">{g.color ? (isAr ? g.color.name_ar : g.color.name_en) : "—"}</T>
                </Row>
                <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 8 }}>
                  {g.list.map((v) => {
                    const val = stock[v.id] ?? String(v.qty);
                    const n = Number(val);
                    return (
                      <View key={v.id} style={{ width: 76, gap: 2, alignItems: "center", opacity: v.active ? 1 : 0.5 }}>
                        <T v="caption" color="mute">{v.size}</T>
                        <Input testID={`admin-stock-${v.sku}`} value={val} onChangeText={(t) => setStock((s) => ({ ...s, [v.id]: t.replace(/[^\d]/g, "").slice(0, 5) }))} keyboardType="number-pad" ltr
                          style={{ textAlign: "center", ...(val !== String(v.qty) ? { borderColor: c.amber } : n === 0 ? { borderColor: c.danger } : {}) }} />
                      </View>
                    );
                  })}
                </View>
              </View>
            ))}
            <Button testID="admin-stock-save" icon={Save} title={tr("احفظ المخزون", "Save stock")} disabled={!changed.length || changed.some((v) => stock[v.id] === "")} loading={busy === "stock"}
              onPress={() => void run("stock", "admin.products.saveStockGrid", Object.fromEntries(changed.flatMap((v) => [[`qty_${v.id}`, stock[v.id]], [`orig_${v.id}`, String(v.qty)]])), tr("انحفظ المخزون", "Stock saved"))} />
            <T v="caption" color="mute">{tr("كل تغيير ينسجل بسجل المخزون باسمك.", "Every change is recorded in the stock history under your name.")}</T>
          </Card>

          <Card title={tr("أكثر", "More")}>
            <Button kind="outline" icon={ExternalLink} title={tr("التعديل الكامل بلوحة الموقع", "Full editor on the website")} onPress={() => openSiteAdmin(`products/${id}`, locale)} />
            <Button kind="outline" icon={Copy} title={tr("نسخة من المنتج (مخفية)", "Duplicate (hidden)")} loading={busy === "dup"} onPress={() => void op("dup", "duplicate", undefined, tr("انعملت نسخة", "Duplicated"))} />
            <Button kind="ghost" icon={Trash2} title={tr("احذف المنتج", "Delete product")} onPress={() => setDel(true)} />
          </Card>

          <Sheet open={del} onClose={() => setDel(false)} title={tr("تحذف المنتج نهائياً؟", "Delete this product permanently?")}
            footer={<Button kind="danger" icon={Trash2} title={tr("إي، احذف", "Yes, delete")} loading={busy === "del"}
              onPress={async () => { if (await op("del", "delete", undefined, tr("انحذف", "Deleted"))) { setDel(false); router.back(); } }} />}>
            <T color="mute">{tr("إذا انطلب قبل، يبقى بالطلبات القديمة بس يختفي من المتجر.", "Past orders keep it; it disappears from the store.")}</T>
          </Sheet>
        </>
      ) : null}
    </AdminPage>
  );
}
