import { useEffect, useState } from "react";
import { Switch, View } from "react-native";
import { useI18n, loc } from "@/lib/i18n";
import { useTheme } from "@/lib/theme";
import type { CatalogQuery } from "@/lib/queries";
import type { Meta } from "@/types/api";
import { Sheet } from "../ui/sheet";
import { Chip } from "../ui/chip";
import { T } from "../ui/text";
import { Input } from "../ui/input";
import { Button } from "../ui/button";

export const SORTS = ["newest", "popular", "price_asc", "price_desc"] as const;

export const activeFilters = (q: CatalogQuery) =>
  (q.sizes?.length ?? 0) + (q.colors?.length ?? 0) + (q.min_price ? 1 : 0) + (q.max_price ? 1 : 0) + (q.in_stock ? 1 : 0) + (q.new ? 1 : 0) + (q.best ? 1 : 0) + (q.limited ? 1 : 0) + (q.customizable ? 1 : 0) + (q.collection ? 1 : 0);

/** The website's shop filters, in a bottom sheet. */
export function FilterSheet({ open, onClose, value, onApply, meta }: { open: boolean; onClose: () => void; value: CatalogQuery; onApply: (q: CatalogQuery) => void; meta?: Meta }) {
  const { t, locale } = useI18n();
  const { c } = useTheme();
  const [q, setQ] = useState<CatalogQuery>(value);
  useEffect(() => {
    if (open) setQ(value);
  }, [open, value]);
  const toggleIn = (k: "sizes" | "colors", v: string) => setQ((x) => ({ ...x, [k]: x[k]?.includes(v) ? x[k]!.filter((y) => y !== v) : [...(x[k] ?? []), v] }));
  const sortLabel = { newest: t.shop.sortNewest, popular: t.shop.sortPopular, price_asc: t.shop.sortPriceAsc, price_desc: t.shop.sortPriceDesc };
  const flags: [keyof CatalogQuery, string][] = [["in_stock", t.shop.inStockOnly], ["new", t.shop.newOnly], ["best", t.shop.bestSellersOnly], ["limited", t.shop.limited], ["customizable", t.product.customizeThis]];
  const Group = ({ title, children }: { title: string; children: React.ReactNode }) => (
    <View style={{ gap: 10 }}>
      <T v="h3">{title}</T>
      <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 8 }}>{children}</View>
    </View>
  );
  return (
    <Sheet
      open={open}
      onClose={onClose}
      title={t.shop.filters}
      footer={
        <View style={{ flexDirection: "row", gap: 10 }}>
          <Button kind="outline" title={t.shop.clearFilters} onPress={() => setQ({ q: value.q, category: value.category, sort: value.sort })} />
          <Button testID="apply-filters" title={t.shop.applyFilters} style={{ flex: 1 }} onPress={() => { onApply(q); onClose(); }} />
        </View>
      }
    >
      <Group title={t.shop.sort}>
        {SORTS.map((s) => <Chip key={s} label={sortLabel[s]} active={(q.sort ?? "newest") === s} onPress={() => setQ((x) => ({ ...x, sort: s }))} />)}
      </Group>
      {meta?.collections.length ? (
        <Group title={t.shop.collection}>
          {meta.collections.map((col) => <Chip key={col.id} label={loc(col as never, "name", locale)} active={q.collection === col.slug} onPress={() => setQ((x) => ({ ...x, collection: x.collection === col.slug ? undefined : col.slug }))} />)}
        </Group>
      ) : null}
      {meta?.sizes.length ? (
        <Group title={t.shop.size}>
          {meta.sizes.map((s) => <Chip key={s.code} testID={`size-${s.code}`} label={s.label} active={!!q.sizes?.includes(s.code)} onPress={() => toggleIn("sizes", s.code)} />)}
        </Group>
      ) : null}
      {meta?.colors.length ? (
        <Group title={t.shop.color}>
          {meta.colors.map((col) => <Chip key={col.id} label={loc(col as never, "name", locale)} swatch={col.hex} active={!!q.colors?.includes(col.code)} onPress={() => toggleIn("colors", col.code)} />)}
        </Group>
      ) : null}
      <View style={{ gap: 10 }}>
        <T v="h3">{t.shop.price}</T>
        <View style={{ flexDirection: "row", gap: 10 }}>
          <View style={{ flex: 1 }}><Input placeholder={t.shop.minPrice} keyboardType="number-pad" value={q.min_price ? String(q.min_price) : ""} onChangeText={(v) => setQ((x) => ({ ...x, min_price: Number(v.replace(/\D/g, "")) || undefined }))} ltr /></View>
          <View style={{ flex: 1 }}><Input placeholder={t.shop.maxPrice} keyboardType="number-pad" value={q.max_price ? String(q.max_price) : ""} onChangeText={(v) => setQ((x) => ({ ...x, max_price: Number(v.replace(/\D/g, "")) || undefined }))} ltr /></View>
        </View>
      </View>
      <View style={{ gap: 4 }}>
        <T v="h3">{t.shop.availability}</T>
        {flags.map(([k, label]) => (
          <View key={k} style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between", paddingVertical: 6 }}>
            <T v="medium">{label}</T>
            <Switch value={!!q[k]} onValueChange={(on) => setQ((x) => ({ ...x, [k]: on || undefined }))} trackColor={{ true: c.pine, false: c.stone }} thumbColor="#FFFFFF" />
          </View>
        ))}
      </View>
    </Sheet>
  );
}
