import { useEffect, useMemo, useRef, useState } from "react";
import { ScrollView, StyleSheet, TextInput, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { router } from "expo-router";
import Animated, { FadeIn } from "react-native-reanimated";
import { ArrowRight, Clock, Search as SearchIcon, X, TrendingUp } from "lucide-react-native";
import { useMeta } from "@/lib/queries";
import { kv } from "@/lib/storage";
import { useI18n, loc } from "@/lib/i18n";
import { useTheme, fonts } from "@/lib/theme";
import { T } from "@/components/ui/text";
import { Chip } from "@/components/ui/chip";
import { Pressy } from "@/components/ui/pressy";
import { ProductGrid } from "@/components/shop/grid";

const RECENT = "tpac:recent-searches";

/** Search: results as you type (same catalogue search as the website), recent searches kept on the phone. */
export default function Search() {
  const insets = useSafeAreaInsets();
  const { c } = useTheme();
  const { t, locale, isAr } = useI18n();
  const meta = useMeta();
  const [text, setText] = useState("");
  const [q, setQ] = useState("");
  const [recent, setRecent] = useState<string[]>([]);
  const input = useRef<import("react-native").TextInputInstance>(null);
  useEffect(() => {
    void kv.get<string[]>(RECENT).then((r) => setRecent(r ?? []));
  }, []);
  useEffect(() => {
    const h = setTimeout(() => setQ(text.trim()), 300);
    return () => clearTimeout(h);
  }, [text]);
  const remember = (v: string) => {
    const s = v.trim();
    if (s.length < 2) return;
    const next = [s, ...recent.filter((x) => x.toLowerCase() !== s.toLowerCase())].slice(0, 8);
    setRecent(next);
    void kv.set(RECENT, next);
  };
  const cats = useMemo(() => (meta.data?.categories ?? []).filter((x) => !x.parent_id), [meta.data]);
  const BackIcon = ArrowRight;

  return (
    <View style={{ flex: 1, backgroundColor: c.bg, paddingTop: insets.top + 6 }}>
      <View style={s.bar}>
        <Pressy accessibilityLabel={isAr ? "رجوع" : "Back"} onPress={() => router.back()} hitSlop={10} style={s.back}>
          <BackIcon size={22} color={c.ink} style={{ transform: [{ scaleX: isAr ? 1 : -1 }] }} />
        </Pressy>
        <View style={[s.search, { backgroundColor: c.surface, borderColor: c.line }]}>
          <SearchIcon size={19} color={c.mute} />
          <TextInput
            ref={input}
            testID="search-input"
            autoFocus
            value={text}
            onChangeText={setText}
            onSubmitEditing={() => remember(text)}
            placeholder={t.nav.searchPlaceholder}
            placeholderTextColor={c.mute}
            returnKeyType="search"
            style={{ flex: 1, fontFamily: fonts.body, fontSize: 15, color: c.ink, textAlign: isAr ? "right" : "left", paddingVertical: 0, outlineWidth: 0 }}
          />
          {text ? (
            <Pressy accessibilityLabel={t.app.clear} onPress={() => { setText(""); input.current?.focus(); }} hitSlop={8}>
              <X size={18} color={c.mute} />
            </Pressy>
          ) : null}
        </View>
      </View>
      {q ? (
        <ProductGrid testID="search-results" query={{ q }} onClear={() => setText("")} />
      ) : (
        <Animated.View entering={FadeIn} style={{ flex: 1 }}>
          <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={{ padding: 16, gap: 26 }}>
            {recent.length ? (
              <View style={{ gap: 10 }}>
                <View style={s.head}>
                  <T v="h3">{isAr ? "عمليات البحث الأخيرة" : "Recent searches"}</T>
                  <Pressy onPress={() => { setRecent([]); void kv.set(RECENT, []); }} hitSlop={8}><T v="small" color="mute">{t.app.clear}</T></Pressy>
                </View>
                {recent.map((r) => (
                  <Pressy key={r} onPress={() => setText(r)} style={s.recent}>
                    <Clock size={17} color={c.mute} />
                    <T style={{ flex: 1 }}>{r}</T>
                  </Pressy>
                ))}
              </View>
            ) : null}
            {cats.length ? (
              <View style={{ gap: 12 }}>
                <T v="h3">{t.shop.category}</T>
                <View style={s.wrap}>
                  {cats.map((x) => <Chip key={x.id} label={loc(x as never, "name", locale)} onPress={() => router.push({ pathname: "/shop", params: { category: x.slug } })} />)}
                </View>
              </View>
            ) : null}
            <View style={{ gap: 12 }}>
              <T v="h3">{isAr ? "اكتشف" : "Discover"}</T>
              <View style={s.wrap}>
                <Chip label={t.nav.newArrivals} onPress={() => router.push({ pathname: "/shop", params: { new: "1" } })} />
                <Chip label={t.nav.bestSellers} onPress={() => router.push({ pathname: "/shop", params: { best: "1" } })} />
                <Chip label={t.nav.collections} onPress={() => router.push("/collections")} />
                <Chip label={t.nav.customDesign} onPress={() => router.push("/design")} />
              </View>
            </View>
            <Pressy onPress={() => router.push("/size-finder")} style={[s.tip, { backgroundColor: c.bone }]}>
              <TrendingUp size={20} color={c.pine} />
              <T v="small" style={{ flex: 1 }}>{isAr ? "محتار بالقياس؟ جرّب «لگّي قياسي» من طولك ووزنك." : "Not sure about size? Try the size finder with your height and weight."}</T>
            </Pressy>
          </ScrollView>
        </Animated.View>
      )}
    </View>
  );
}

const s = StyleSheet.create({
  bar: { flexDirection: "row", alignItems: "center", gap: 6, paddingHorizontal: 10, paddingBottom: 8 },
  back: { width: 40, height: 44, alignItems: "center", justifyContent: "center" },
  search: { flex: 1, flexDirection: "row", alignItems: "center", gap: 10, height: 48, borderRadius: 24, paddingHorizontal: 16, borderWidth: 1 },
  head: { flexDirection: "row", justifyContent: "space-between", alignItems: "center" },
  recent: { flexDirection: "row", alignItems: "center", gap: 12, paddingVertical: 8 },
  wrap: { flexDirection: "row", flexWrap: "wrap", gap: 8 },
  tip: { flexDirection: "row", alignItems: "center", gap: 12, padding: 16, borderRadius: 18 },
});
