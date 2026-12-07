import type { ReactNode } from "react";
import { KeyboardAvoidingView, Platform, ScrollView, View } from "react-native";
import { Image } from "expo-image";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import Animated, { FadeInDown } from "react-native-reanimated";
import { useTheme } from "@/lib/theme";
import { Header } from "../header";
import { T } from "../ui/text";

/** Shared frame for sign in / sign up / forgot password. */
export function AuthShell({ title, body, children }: { title: string; body?: string; children: ReactNode }) {
  const { c, scheme } = useTheme();
  const insets = useSafeAreaInsets();
  return (
    <View style={{ flex: 1, backgroundColor: c.bg }}>
      <Header cart={false} />
      <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === "ios" ? "padding" : undefined}>
        <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={{ paddingHorizontal: 20, paddingBottom: insets.bottom + 40, gap: 22 }}>
          <Animated.View entering={FadeInDown.duration(380)} style={{ gap: 10, paddingTop: 4 }}>
            <Image source={scheme === "dark" ? require("@/assets/logo-white.png") : require("@/assets/logo-black.png")} style={{ width: 72, height: 38, alignSelf: "flex-start" }} contentFit="contain" accessibilityLabel="TPAC" />
            <T v="hero">{title}</T>
            {body ? <T color="mute">{body}</T> : null}
          </Animated.View>
          <Animated.View entering={FadeInDown.delay(90).duration(380)} style={{ gap: 14 }}>{children}</Animated.View>
        </ScrollView>
      </KeyboardAvoidingView>
    </View>
  );
}

export function Alert({ tone = "danger", children }: { tone?: "danger" | "pine" | "amber"; children: ReactNode }) {
  const { c } = useTheme();
  const bg = tone === "danger" ? c.dangerSoft : tone === "pine" ? c.pineSoft : c.amberSoft;
  return <View accessibilityRole="alert" style={{ backgroundColor: bg, borderRadius: 14, padding: 14, gap: 10 }}>{typeof children === "string" ? <T v="small" color={tone === "danger" ? "danger" : "ink"}>{children}</T> : children}</View>;
}
