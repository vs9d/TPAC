import { View } from "react-native";
import { router } from "expo-router";
import { HeartHandshake } from "lucide-react-native";
import { useMeta } from "@/lib/queries";
import { useI18n, loc } from "@/lib/i18n";
import { radius, useTheme } from "@/lib/theme";
import { Header } from "@/components/header";
import { T } from "@/components/ui/text";
import { Img } from "@/components/ui/img";
import { Button } from "@/components/ui/button";
import { ProductGrid } from "@/components/shop/grid";

/** Hoodies for couples (thetpac.com/couples): the «couples» collection, and designing your own pair. */
const SLUG = "couples";

export default function CouplesScreen() {
  const { c } = useTheme();
  const { isAr, locale } = useI18n();
  const tr = (a: string, e: string) => (isAr ? a : e);
  const meta = useMeta();
  const col = meta.data?.collections.find((x) => x.slug === SLUG);
  const name = col ? loc(col as never, "name", locale) : tr("للمرتبطين", "For couples");
  const desc = (col ? loc(col as never, "description", locale) : "") || tr("هوديات بالأزواج لك ولشريكك — تصاميم تكمّل بعض.", "Matching hoodies for you and your other half.");
  const image = (col as { image_url?: string | null } | undefined)?.image_url ?? null;
  return (
    <View style={{ flex: 1, backgroundColor: c.bg }}>
      <Header title={tr("للمرتبطين", "For couples")} />
      <ProductGrid
        testID="couples-grid"
        query={{ collection: SLUG }}
        header={
          <View style={{ marginHorizontal: 16, marginTop: 8, marginBottom: 16, borderRadius: radius.xl, overflow: "hidden", backgroundColor: c.ink }}>
            {image ? <Img src={image} style={{ position: "absolute", inset: 0, opacity: 0.45 }} /> : null}
            <View style={{ padding: 20, gap: 10 }}>
              <View style={{ flexDirection: "row", alignItems: "center", gap: 6 }}>
                <HeartHandshake size={15} color={c.amber} />
                <T v="caption" style={{ color: c.amber }}>{tr("للمرتبطين", "For couples")}</T>
              </View>
              <T v="hero" style={{ color: c.bg }}>{name} 💞</T>
              <T style={{ color: "rgba(255,255,255,0.8)" }}>{desc}</T>
              <Button testID="couples-design" kind="amber" icon={HeartHandshake} title={tr("صمّموا طقمكم بنفسكم", "Design your own pair")}
                onPress={() => router.push({ pathname: "/design", params: { garment: "hoodie", couple: "1" } })} />
            </View>
          </View>
        }
      />
    </View>
  );
}
