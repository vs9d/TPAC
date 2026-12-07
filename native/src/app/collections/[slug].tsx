import { View } from "react-native";
import { useLocalSearchParams } from "expo-router";
import { useMeta } from "@/lib/queries";
import { useI18n, loc } from "@/lib/i18n";
import { useTheme } from "@/lib/theme";
import { Header } from "@/components/header";
import { T } from "@/components/ui/text";
import { ProductGrid } from "@/components/shop/grid";

/** One collection and its products (thetpac.com/collections/[slug]). */
export default function CollectionScreen() {
  const { slug } = useLocalSearchParams<{ slug: string }>();
  const { c } = useTheme();
  const { t, locale } = useI18n();
  const meta = useMeta();
  const col = meta.data?.collections.find((x) => x.slug === slug);
  const desc = col ? loc(col as never, "description", locale) : "";
  return (
    <View style={{ flex: 1, backgroundColor: c.bg }}>
      <Header title={col ? loc(col as never, "name", locale) : t.shop.collection} />
      <ProductGrid
        testID="collection-grid"
        query={{ collection: slug }}
        header={
          <View style={{ paddingHorizontal: 16, paddingTop: 8, paddingBottom: 16, gap: 8 }}>
            <T v="caption" style={{ color: c.amberDeep }}>{t.shop.collection}</T>
            <T v="hero">{col ? loc(col as never, "name", locale) : ""}</T>
            {desc ? <T color="mute">{desc}</T> : null}
          </View>
        }
      />
    </View>
  );
}
