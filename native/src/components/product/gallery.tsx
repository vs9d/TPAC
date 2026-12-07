import { useState } from "react";
import { FlatList, Modal, ScrollView, StyleSheet, useWindowDimensions, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { X } from "lucide-react-native";
import { useI18n, loc } from "@/lib/i18n";
import { useTheme } from "@/lib/theme";
import type { ProductImage } from "@/types/api";
import { Img } from "../ui/img";
import { Pressy } from "../ui/pressy";
import { IconButton } from "../ui/icon-button";
import { T } from "../ui/text";

/** Swipeable product photos (per colour) with page dots; tap to view full screen and pinch to zoom. */
export function Gallery({ images, name }: { images: ProductImage[]; name: string }) {
  const { width } = useWindowDimensions();
  const { c } = useTheme();
  const { locale, t } = useI18n();
  const insets = useSafeAreaInsets();
  const [i, setI] = useState(0);
  const [zoom, setZoom] = useState<number | null>(null);
  const h = Math.min(width * 1.18, 620);
  const list = images.length ? images : [{ id: "none", url: "", alt_ar: null, alt_en: null, color_id: null, sort_order: 0 } as ProductImage];
  return (
    <View testID="gallery">
      <FlatList
        data={list}
        horizontal
        pagingEnabled
        showsHorizontalScrollIndicator={false}
        keyExtractor={(x) => x.id}
        onMomentumScrollEnd={(e) => setI(Math.round(Math.abs(e.nativeEvent.contentOffset.x) / width))}
        renderItem={({ item, index }) => (
          <Pressy scale={1} onPress={() => item.url && setZoom(index)} accessibilityLabel={`${t.product.zoom} — ${loc(item as never, "alt", locale) || name}`}>
            <Img src={item.url} style={{ width, height: h }} />
          </Pressy>
        )}
      />
      {list.length > 1 ? (
        <View style={s.dots}>
          {list.map((x, k) => <View key={x.id} style={[s.dot, { width: k === i ? 18 : 6, backgroundColor: k === i ? c.ink : "rgba(12,18,16,0.25)" }]} />)}
        </View>
      ) : null}
      <Modal visible={zoom != null} animationType="fade" onRequestClose={() => setZoom(null)} statusBarTranslucent>
        <View style={{ flex: 1, backgroundColor: "#0B110F" }}>
          <FlatList
            data={list}
            horizontal
            pagingEnabled
            initialScrollIndex={zoom ?? 0}
            getItemLayout={(_, k) => ({ length: width, offset: width * k, index: k })}
            keyExtractor={(x) => x.id}
            showsHorizontalScrollIndicator={false}
            renderItem={({ item }) => (
              <ScrollView style={{ width }} contentContainerStyle={{ flexGrow: 1, justifyContent: "center" }} maximumZoomScale={4} minimumZoomScale={1} centerContent showsVerticalScrollIndicator={false} showsHorizontalScrollIndicator={false}>
                <Img src={item.url} contentFit="contain" style={{ width, height: width * 1.3, backgroundColor: "transparent" }} />
              </ScrollView>
            )}
          />
          <View style={[s.close, { top: insets.top + 10 }]}>
            <IconButton icon={X} label={t.common.close} tone="glass" onPress={() => setZoom(null)} />
          </View>
          <T v="small" center style={{ color: "rgba(255,255,255,0.6)", paddingBottom: insets.bottom + 16 }}>{name}</T>
        </View>
      </Modal>
    </View>
  );
}

const s = StyleSheet.create({
  dots: { position: "absolute", bottom: 14, alignSelf: "center", flexDirection: "row", gap: 5, backgroundColor: "rgba(255,255,255,0.75)", paddingHorizontal: 8, paddingVertical: 6, borderRadius: 999 },
  dot: { height: 6, borderRadius: 3 },
  close: { position: "absolute", end: 16 },
});
