import { forwardRef, useState } from "react";
import { Platform, StyleSheet, TextInput, View, type TextInputProps, type TextInputInstance } from "react-native";
import { fonts, radius, useTheme } from "@/lib/theme";
import { useI18n } from "@/lib/i18n";
import { T } from "./text";

export interface InputProps extends TextInputProps {
  label?: string;
  hint?: string;
  error?: string | null;
  ltr?: boolean;
}

/** Labelled text field with the error right under it. */
export const Input = forwardRef<TextInputInstance, InputProps>(function Input({ label, hint, error, ltr, style, onFocus, onBlur, ...rest }, ref) {
  const { c } = useTheme();
  const { isAr } = useI18n();
  const [focus, setFocus] = useState(false);
  // emails, phones and codes read left-to-right even in Arabic
  const align = ltr ? (isAr ? "right" : "left") : isAr ? "right" : "left";
  return (
    <View style={{ gap: 6 }}>
      {label ? <T v="label">{label}</T> : null}
      <TextInput
        ref={ref}
        placeholderTextColor={c.mute}
        {...rest}
        onFocus={(e) => { setFocus(true); onFocus?.(e); }}
        onBlur={(e) => { setFocus(false); onBlur?.(e); }}
        style={[
          s.input,
          { color: c.ink, backgroundColor: c.surface, borderColor: error ? c.danger : focus ? c.pine : c.line, textAlign: Platform.OS === "web" ? (isAr ? "right" : "left") : align, writingDirection: ltr ? "ltr" : isAr ? "rtl" : "ltr" },
          Platform.OS === "web" && ({ outlineWidth: 0 } as object),
          rest.multiline && { minHeight: 96, paddingTop: 14, textAlignVertical: "top" },
          style,
        ]}
      />
      {error ? <T v="small" color="danger">{error}</T> : hint ? <T v="small" color="mute">{hint}</T> : null}
    </View>
  );
});

const s = StyleSheet.create({
  input: { minHeight: 52, borderWidth: 1.5, borderRadius: radius.md, paddingHorizontal: 16, fontFamily: fonts.body, fontSize: 16 },
});
