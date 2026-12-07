import { useRef, useState } from "react";
import { FlatList, StyleSheet, useWindowDimensions, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { router } from "expo-router";
import { Image } from "expo-image";
import { LinearGradient } from "expo-linear-gradient";
import { StatusBar } from "expo-status-bar";
import Animated, { FadeInDown } from "react-native-reanimated";
import { useHome } from "@/lib/queries";
import { useI18n } from "@/lib/i18n";
import { useSettings } from "@/lib/settings";
import { T } from "@/components/ui/text";
import { Img } from "@/components/ui/img";
import { Pressy } from "@/components/ui/pressy";
import { Button } from "@/components/ui/button";

const NIGHT = "#0B110F";
const AMBER = "#E3963C";

/**
 * First launch: three slides over real TPAC photos (hero banners, then new arrivals), a language switch,
 * and the way in — shop as a guest, sign in, or create an account (same account as the website).
 */
export default function Welcome() {
  const { width, height } = useWindowDimensions();
  const insets = useSafeAreaInsets();
  const { t, locale } = useI18n();
  const setLocale = useSettings((s) => s.setLocale);
  const finish = useSettings((s) => s.finishOnboarding);
  const home = useHome();
  const [i, setI] = useState(0);
  const list = useRef<FlatList>(null);
  const slides = t.app.welcome.slides;

  const photos = [
    ...(home.data?.banners.hero ?? []).map((b) => b.image_url),
    ...(home.data?.newArrivals ?? []).map((p) => p.images[0]?.url),
    ...(home.data?.bestSellers ?? []).map((p) => p.images[0]?.url),
  ].filter((u): u is string => !!u);
  const photo = (k: number) => photos[k] ?? photos[0] ?? null;

  const go = (to: "/(tabs)" | "/account/login" | "/account/register") => {
    finish();
    router.replace("/(tabs)");
    if (to !== "/(tabs)") router.push(to);
  };
  const next = () => {
    if (i < slides.length - 1) {
      list.current?.scrollToIndex({ index: i + 1, animated: true });
      setI(i + 1);
    }
    else go("/(tabs)");
  };

  return (
    <View style={{ flex: 1, backgroundColor: NIGHT }} testID="welcome">
      <StatusBar style="light" />
      <FlatList
        ref={list}
        style={StyleSheet.absoluteFill}
        data={slides}
        horizontal
        pagingEnabled
        bounces={false}
        showsHorizontalScrollIndicator={false}
        keyExtractor={(_, k) => String(k)}
        getItemLayout={(_, k) => ({ length: width, offset: width * k, index: k })}
        onMomentumScrollEnd={(e) => setI(Math.round(Math.abs(e.nativeEvent.contentOffset.x) / width))}
        onScroll={(e) => {
          const k = Math.round(Math.abs(e.nativeEvent.contentOffset.x) / width);
          if (k !== i && Math.abs(Math.abs(e.nativeEvent.contentOffset.x) - k * width) < 4) setI(k);
        }}
        scrollEventThrottle={64}
        renderItem={({ index }) => (
          <View style={{ width, height }}>
            {photo(index) ? <Img src={photo(index)} style={[StyleSheet.absoluteFill, { backgroundColor: NIGHT }]} transition={400} /> : <View style={[s.blob, { backgroundColor: AMBER }]} />}
            <LinearGradient colors={["rgba(11,17,15,0.55)", "rgba(11,17,15,0.05)", "rgba(11,17,15,0.7)", NIGHT]} locations={[0, 0.28, 0.55, 0.8]} style={StyleSheet.absoluteFill} />
          </View>
        )}
      />

      <View style={[s.top, { paddingTop: insets.top + 8 }]} pointerEvents="box-none">
        <Image source={require("@/assets/logo-white.png")} style={{ width: 84, height: 44 }} contentFit="contain" accessibilityLabel="TPAC" />
        <View style={{ flexDirection: "row", gap: 8 }}>
          <View style={s.lang} accessibilityRole="radiogroup">
            {(["ar", "en"] as const).map((l) => (
              <Pressy key={l} testID={`welcome-lang-${l}`} accessibilityRole="radio" accessibilityState={{ selected: locale === l }} onPress={() => setLocale(l)} style={[s.langBtn, locale === l && { backgroundColor: "#FFFFFF" }]}>
                <T v="caption" style={{ color: locale === l ? NIGHT : "#FFFFFF", fontSize: 12 }}>{l === "ar" ? "عربي" : "EN"}</T>
              </Pressy>
            ))}
          </View>
          {i < slides.length - 1 ? (
            <Pressy testID="welcome-skip" onPress={() => go("/(tabs)")} style={s.skip}>
              <T v="label" style={{ color: "#FFFFFF" }}>{t.app.welcome.skip}</T>
            </Pressy>
          ) : null}
        </View>
      </View>

      <View style={[s.bottom, { paddingBottom: insets.bottom + 16 }]} pointerEvents="box-none">
        <Animated.View key={`${i}-${locale}`} entering={FadeInDown.duration(380)} style={{ gap: 10 }}>
          <T v="caption" style={{ color: AMBER, letterSpacing: 1.2 }}>TPAC STORE · 0{i + 1}</T>
          <T v="hero" style={{ color: "#FFFFFF", fontSize: 32, lineHeight: 44 }}>{slides[i]?.title}</T>
          <T v="body" style={{ color: "rgba(255,255,255,0.78)" }}>{slides[i]?.body}</T>
        </Animated.View>
        <View style={s.dots}>
          {slides.map((_, k) => <View key={k} style={[s.dot, { width: k === i ? 22 : 7, backgroundColor: k === i ? AMBER : "rgba(255,255,255,0.35)" }]} />)}
        </View>
        <Button testID="welcome-next" kind="amber" size="lg" title={i < slides.length - 1 ? t.app.welcome.next : t.app.welcome.start} onPress={next} full />
        <View style={{ flexDirection: "row", gap: 10 }}>
          <Pressy testID="welcome-signin" onPress={() => go("/account/login")} style={s.ghost}>
            <T v="label" style={{ color: "#FFFFFF" }}>{t.app.welcome.signIn}</T>
          </Pressy>
          <Pressy testID="welcome-register" onPress={() => go("/account/register")} style={s.ghost}>
            <T v="label" style={{ color: "#FFFFFF" }}>{t.app.welcome.register}</T>
          </Pressy>
        </View>
        <T v="caption" center style={{ color: "rgba(255,255,255,0.55)" }}>{t.app.welcome.sameAccount}</T>
      </View>
    </View>
  );
}

const s = StyleSheet.create({
  top: { position: "absolute", top: 0, start: 0, end: 0, flexDirection: "row", alignItems: "center", justifyContent: "space-between", paddingHorizontal: 20 },
  lang: { flexDirection: "row", padding: 3, borderRadius: 999, backgroundColor: "rgba(255,255,255,0.14)" },
  langBtn: { minWidth: 44, height: 34, borderRadius: 17, alignItems: "center", justifyContent: "center", paddingHorizontal: 10 },
  skip: { height: 40, paddingHorizontal: 14, borderRadius: 20, alignItems: "center", justifyContent: "center", backgroundColor: "rgba(255,255,255,0.14)" },
  bottom: { position: "absolute", start: 0, end: 0, bottom: 0, paddingHorizontal: 22, gap: 16 },
  dots: { flexDirection: "row", gap: 6 },
  dot: { height: 7, borderRadius: 4 },
  ghost: { flex: 1, height: 50, borderRadius: 25, alignItems: "center", justifyContent: "center", borderWidth: 1.5, borderColor: "rgba(255,255,255,0.35)" },
  blob: { position: "absolute", width: 320, height: 320, borderRadius: 160, top: 80, end: -90, opacity: 0.85 },
});
