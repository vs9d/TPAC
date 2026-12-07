import { useEffect, useMemo, useState } from "react";
import { FlatList, StyleSheet, TextInput, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useLocalSearchParams } from "expo-router";
import { Search, SlidersHorizontal, X } from "lucide-react-native";
import { useMeta, type CatalogQuery } from "@/lib/queries";
import { useI18n, loc } from "@/lib/i18n";
import { useTheme, fonts } from "@/lib/theme";
import { T } from "@/components/ui/text";
import { Chip } from "@/components/ui/chip";
import { Pressy } from "@/components/ui/pressy";
import { CartButton } from "@/components/cart-button";
import { OfflineBar } from "@/components/state";
import { TAB_BAR_SPACE } from "@/components/tab-bar";
import { ProductGrid } from "@/components/shop/grid";
import { FilterSheet, activeFilters } from "@/components/shop/filters";

type Params = { q?: string; category?: string; collection?: string; new?: string; sort?: string; best?: string; limited?: string };

/** Shop: search, categories, filters and sorting — the same catalogue search as thetpac.com/shop. */
export default function Shop() {
  const p = useLocalSearchParams<Params>();
  const insets = useSafeAreaInsets();
  const { c } = useTheme();
  const { t, locale, isAr } = useI18n();
  const meta = useMeta();
  const [text, setText] = useState(p.q ?? "");
  const [query, setQuery] = useState<CatalogQuery>({});
  const [open, setOpen] = useState(false);

  // links from home, banners and notifications set the starting filters
  useEffect(() => {
    setQuery({
      q: p.q || undefined,
      category: p.category || undefined,
      collection: p.collection || undefined,
      new: p.new ? true : undefined,
      best: p.best ? true : undefined,
      limited: p.limited ? true : undefined,
      sort: (p.sort as CatalogQuery["sort"]) || undefined,
    });
    setText(p.q ?? "");
  }, [p.q, p.category, p.collection, p.new, p.sort, p.best, p.limited]);

  // search as you type (after a short pause)
  useEffect(() => {
    const h = setTimeout(() => setQuery((q) => (q.q === (text.trim() || undefined) ? q : { ...q, q: text.trim() || undefined })), 350);
    return () => clearTimeout(h);
  }, [text]);

  const cats = useMemo(() => (meta.data?.categories ?? []).filter((x) => !x.parent_id), [meta.data]);
  const n = activeFilters(query);

  return (
    <View style={{ flex: 1, backgroundColor: c.bg }}>
      <View style={[s.top, { paddingTop: insets.top + 8 }]}>
        <T v="display" style={{ flex: 1 }}>{t.shop.title}</T>
        <CartButton />
      </View>
      <View style={s.searchRow}>
        <View style={[s.search, { backgroundColor: c.surface, borderColor: c.line }]}>
          <Search size={19} color={c.mute} />
          <TextInput
            testID="shop-search"
            value={text}
            onChangeText={setText}
            placeholder={t.nav.searchPlaceholder}
            placeholderTextColor={c.mute}
            returnKeyType="search"
            style={{ flex: 1, fontFamily: fonts.body, fontSize: 15, color: c.ink, textAlign: isAr ? "right" : "left", paddingVertical: 0, outlineWidth: 0 }}
          />
          {text ? (
            <Pressy accessibilityLabel={t.app.clear} onPress={() => setText("")} hitSlop={8}>
              <X size={18} color={c.mute} />
            </Pressy>
          ) : null}
        </View>
        <Pressy testID="open-filters" accessibilityLabel={t.shop.filters} onPress={() => setOpen(true)} style={[s.filterBtn, { backgroundColor: c.ink }]}>
          <SlidersHorizontal size={20} color={c.bg} />
          {n ? (
            <View style={[s.count, { backgroundColor: c.amber, borderColor: c.bg }]}>
              <T v="caption" style={{ color: "#1A1206", fontSize: 10, lineHeight: 13 }}>{String(n)}</T>
            </View>
          ) : null}
        </Pressy>
      </View>
      <OfflineBar />
      <ProductGrid
        testID="shop-grid"
        query={query}
        bottomSpace={TAB_BAR_SPACE}
        onClear={() => { setText(""); setQuery({}); }}
        header={
          <FlatList
            horizontal
            data={[{ id: "all", slug: "", name_ar: t.shop.allProducts, name_en: t.shop.allProducts }, ...cats]}
            keyExtractor={(x) => x.id}
            showsHorizontalScrollIndicator={false}
            contentContainerStyle={{ paddingHorizontal: 16, gap: 8, paddingVertical: 12 }}
            renderItem={({ item }) => (
              <Chip testID={`cat-${item.slug || "all"}`} label={loc(item as never, "name", locale)} active={(query.category ?? "") === item.slug} onPress={() => setQuery((q) => ({ ...q, category: item.slug || undefined }))} />
            )}
          />
        }
      />
      <FilterSheet open={open} onClose={() => setOpen(false)} value={query} onApply={setQuery} meta={meta.data} />
    </View>
  );
}

const s = StyleSheet.create({
  top: { flexDirection: "row", alignItems: "center", paddingHorizontal: 16, paddingBottom: 8 },
  searchRow: { flexDirection: "row", gap: 10, paddingHorizontal: 16, alignItems: "center" },
  search: { flex: 1, flexDirection: "row", alignItems: "center", gap: 10, height: 50, borderRadius: 25, paddingHorizontal: 16, borderWidth: 1 },
  filterBtn: { width: 50, height: 50, borderRadius: 25, alignItems: "center", justifyContent: "center" },
  count: { position: "absolute", top: -3, end: -3, minWidth: 19, height: 19, borderRadius: 10, alignItems: "center", justifyContent: "center", borderWidth: 2 },
});
