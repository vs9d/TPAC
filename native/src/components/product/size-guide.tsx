import { View } from "react-native";
import { router } from "expo-router";
import { SIZE_CHARTS, type SizeRow } from "@site/size-chart";
import { useI18n } from "@/lib/i18n";
import { useTheme } from "@/lib/theme";
import { Sheet } from "../ui/sheet";
import { T } from "../ui/text";
import { Button } from "../ui/button";

const rows = (list: SizeRow[]): Record<string, [number, number, number]> => Object.fromEntries(list.map((r) => [r.size, [r.width, r.length, r.sleeve]]));
// same tables as the website (chest width flat, body length, sleeve length, in cm)
const CHARTS: Record<string, Record<string, [number, number, number]>> = {
  tshirt: rows(SIZE_CHARTS.tshirt),
  oversized: { S: [56, 70, 23], M: [59, 72, 24], L: [62, 74, 25], XL: [65, 76, 26], XXL: [68, 78, 27], "3XL": [71, 80, 28], "4XL": [74, 82, 29], "5XL": [77, 84, 30] },
  longsleeve: { S: [49, 69, 61], M: [52, 72, 62], L: [55, 74, 63], XL: [58, 76, 64], XXL: [61, 78, 65], "3XL": [64, 80, 66], "4XL": [67, 82, 67], "5XL": [70, 84, 68] },
  hoodie: rows(SIZE_CHARTS.hoodie),
  sweatshirt: rows(SIZE_CHARTS.sweatshirt),
};

export function SizeGuide({ open, onClose, garment }: { open: boolean; onClose: () => void; garment: string }) {
  const { t, isAr } = useI18n();
  const { c } = useTheme();
  const chart = CHARTS[garment] ?? CHARTS.tshirt;
  return (
    <Sheet open={open} onClose={onClose} title={t.product.sizeGuide}>
      <View style={{ borderRadius: 16, overflow: "hidden", borderWidth: 1, borderColor: c.line }}>
        <View style={{ flexDirection: "row", backgroundColor: c.ink, paddingVertical: 10 }}>
          {t.product.sizeGuideCols.map((h) => <T key={h} v="caption" center style={{ flex: 1, color: c.bg, fontSize: 12 }}>{h}</T>)}
        </View>
        {Object.entries(chart).map(([size, [w, l, sl]], k) => (
          <View key={size} style={{ flexDirection: "row", paddingVertical: 11, backgroundColor: k % 2 ? c.bone : c.surface }}>
            <T v="label" center style={{ flex: 1 }}>{size}</T>
            {[w, l, sl].map((n, j) => <T key={j} v="body" center style={{ flex: 1 }}>{String(n)}</T>)}
          </View>
        ))}
      </View>
      <T v="small" color="mute">{t.product.sizeGuideNote}</T>
      <Button kind="soft" title={isAr ? "ما تعرف قياسك؟ احسبه هنا" : "Not sure? Find your size"} onPress={() => { onClose(); router.push({ pathname: "/size-finder", params: { product: garment === "hoodie" || garment === "sweatshirt" ? garment : "tshirt" } }); }} />
    </Sheet>
  );
}
