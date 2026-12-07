import type { ReactNode } from "react";
import { KeyboardAvoidingView, Modal, Platform, Pressable, ScrollView, StyleSheet, View } from "react-native";
import Animated, { SlideInDown, SlideOutDown, FadeIn, FadeOut } from "react-native-reanimated";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { X } from "lucide-react-native";
import { useI18n } from "@/lib/i18n";
import { useTheme } from "@/lib/theme";
import { T } from "./text";
import { IconButton } from "./icon-button";

/** Bottom sheet (filters, sizes, options) with a dimmed backdrop. */
export function Sheet({ open, onClose, title, children, footer }: { open: boolean; onClose: () => void; title?: string; children: ReactNode; footer?: ReactNode }) {
  const { c } = useTheme();
  const { dir, t } = useI18n();
  const insets = useSafeAreaInsets();
  return (
    <Modal visible={open} transparent animationType="none" onRequestClose={onClose} statusBarTranslucent>
      {open ? (
        <View style={[StyleSheet.absoluteFill, { direction: dir }]}>
          <Animated.View entering={FadeIn.duration(180)} exiting={FadeOut.duration(160)} style={[StyleSheet.absoluteFill, { backgroundColor: c.overlay }]}>
            <Pressable style={{ flex: 1 }} onPress={onClose} accessibilityLabel={t.common.close} />
          </Animated.View>
          <KeyboardAvoidingView behavior={Platform.OS === "ios" ? "padding" : undefined} style={{ flex: 1, justifyContent: "flex-end" }} pointerEvents="box-none">
            <Animated.View entering={SlideInDown.springify().damping(20).stiffness(180)} exiting={SlideOutDown.duration(200)} style={[s.panel, { backgroundColor: c.bg, paddingBottom: Math.max(insets.bottom, 16) }]}>
              <View style={[s.grip, { backgroundColor: c.stone }]} />
              {title ? (
                <View style={s.head}>
                  <T v="title" style={{ flex: 1 }}>{title}</T>
                  <IconButton icon={X} label={t.common.close} onPress={onClose} size={38} />
                </View>
              ) : null}
              <ScrollView style={{ maxHeight: 520 }} contentContainerStyle={{ paddingHorizontal: 20, paddingBottom: 12, gap: 16 }} keyboardShouldPersistTaps="handled">
                {children}
              </ScrollView>
              {footer ? <View style={{ paddingHorizontal: 20, paddingTop: 8 }}>{footer}</View> : null}
            </Animated.View>
          </KeyboardAvoidingView>
        </View>
      ) : null}
    </Modal>
  );
}

const s = StyleSheet.create({
  panel: { borderTopStartRadius: 28, borderTopEndRadius: 28, paddingTop: 10, maxHeight: "88%" },
  grip: { alignSelf: "center", width: 42, height: 5, borderRadius: 3, marginBottom: 8 },
  head: { flexDirection: "row", alignItems: "center", paddingHorizontal: 20, paddingBottom: 8 },
});
