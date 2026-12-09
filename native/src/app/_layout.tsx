import { useEffect, useState } from "react";
import { I18nManager, View } from "react-native";
import { Stack, LocaleProvider, ThemeProvider, DarkTheme, DefaultTheme } from "expo-router";
import * as SplashScreen from "expo-splash-screen";
import { StatusBar } from "expo-status-bar";
import { useFonts } from "expo-font";
import { GestureHandlerRootView } from "react-native-gesture-handler";
import { SafeAreaProvider } from "react-native-safe-area-context";
import { PersistQueryClientProvider } from "@tanstack/react-query-persist-client";
import Constants from "expo-constants";
import { queryClient, persister } from "@/lib/query";
import { useSettings } from "@/lib/settings";
import { useSession } from "@/lib/session";
import { useWishlist } from "@/lib/wishlist";
import { useI18n } from "@/lib/i18n";
import { useTheme } from "@/lib/theme";
import { ToastHost } from "@/components/ui/toast";
import { CartSync } from "@/components/cart-sync";
import { AppEffects } from "@/components/app-effects";
import { Intro } from "@/components/intro";

void SplashScreen.preventAutoHideAsync().catch(() => undefined);
// the native splash is plain black and the video intro (components/intro.tsx) carries on from it
SplashScreen.setOptions({ duration: 0, fade: false });

export default function RootLayout() {
  const [fonts] = useFonts({
    Cairo_700Bold: require("@expo-google-fonts/cairo/700Bold/Cairo_700Bold.ttf"),
    Cairo_800ExtraBold: require("@expo-google-fonts/cairo/800ExtraBold/Cairo_800ExtraBold.ttf"),
    ReadexPro_400Regular: require("@expo-google-fonts/readex-pro/400Regular/ReadexPro_400Regular.ttf"),
    ReadexPro_500Medium: require("@expo-google-fonts/readex-pro/500Medium/ReadexPro_500Medium.ttf"),
    ReadexPro_600SemiBold: require("@expo-google-fonts/readex-pro/600SemiBold/ReadexPro_600SemiBold.ttf"),
  });
  const ready = useSettings((s) => s.ready);
  const [booted, setBooted] = useState(false);

  useEffect(() => {
    void (async () => {
      await useSettings.getState().load();
      setBooted(true);
      await useSession.getState().init();
      if (useSession.getState().status === "signed_in") void useWishlist.getState().pull();
    })();
  }, []);

  useEffect(() => {
    if (fonts && ready && booted) void SplashScreen.hideAsync().catch(() => undefined);
  }, [fonts, ready, booted]);

  if (!fonts || !ready) return null;
  return (
    <GestureHandlerRootView style={{ flex: 1 }}>
      <SafeAreaProvider>
        <PersistQueryClientProvider client={queryClient} persistOptions={{ persister, maxAge: 1000 * 60 * 60 * 24 * 3, buster: String(Constants.expoConfig?.version ?? "1") }}>
          <Shell />
        </PersistQueryClientProvider>
      </SafeAreaProvider>
    </GestureHandlerRootView>
  );
}

function Shell() {
  const { dir, isAr } = useI18n();
  const { c, scheme } = useTheme();
  const base = scheme === "dark" ? DarkTheme : DefaultTheme;
  // the system direction catches up on the next launch; until then screens slide the right way by hand
  const animation = isAr === I18nManager.isRTL ? "default" : isAr ? "slide_from_left" : "slide_from_right";
  return (
    <LocaleProvider direction={dir}>
      <ThemeProvider value={{ ...base, colors: { ...base.colors, background: c.bg, card: c.bg, text: c.ink, border: c.line, primary: c.pine } }}>
        <View style={{ flex: 1, direction: dir, backgroundColor: c.bg }}>
          <StatusBar style={scheme === "dark" ? "light" : "dark"} />
          <Stack screenOptions={{ headerShown: false, contentStyle: { backgroundColor: c.bg }, animation, fullScreenGestureEnabled: true }}>
            <Stack.Screen name="(tabs)" />
            <Stack.Screen name="cart" />
            <Stack.Screen name="search" options={{ animation: "fade" }} />
            <Stack.Screen name="checkout/success" options={{ gestureEnabled: false, animation: "fade" }} />
          </Stack>
          <CartSync />
          <AppEffects />
          <ToastHost />
          <Intro />
        </View>
      </ThemeProvider>
    </LocaleProvider>
  );
}
