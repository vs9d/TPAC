import { Platform, Text, type TextProps, type TextStyle } from "react-native";
import { fonts, useTheme, type Palette } from "@/lib/theme";

type Variant = "hero" | "display" | "title" | "h3" | "body" | "medium" | "label" | "small" | "caption";
const V: Record<Variant, TextStyle> = {
  hero: { fontFamily: fonts.display, fontSize: 34, lineHeight: 44 },
  display: { fontFamily: fonts.display, fontSize: 26, lineHeight: 36 },
  title: { fontFamily: fonts.displayBold, fontSize: 20, lineHeight: 30 },
  h3: { fontFamily: fonts.displayBold, fontSize: 17, lineHeight: 26 },
  body: { fontFamily: fonts.body, fontSize: 15, lineHeight: 24 },
  medium: { fontFamily: fonts.medium, fontSize: 15, lineHeight: 24 },
  label: { fontFamily: fonts.semibold, fontSize: 14, lineHeight: 20 },
  small: { fontFamily: fonts.body, fontSize: 13, lineHeight: 20 },
  caption: { fontFamily: fonts.medium, fontSize: 11, lineHeight: 16, letterSpacing: 0.2 },
};

// "left" follows the layout direction on iOS / Android (start), the web needs "start"
const START = (Platform.OS === "web" ? "start" : "left") as TextStyle["textAlign"];

export interface TProps extends TextProps {
  v?: Variant;
  color?: keyof Palette;
  center?: boolean;
}

/** All text in the app: TPAC fonts, theme colours, start-aligned in Arabic and English. */
export function T({ v = "body", color = "ink", center, style, ...rest }: TProps) {
  const { c } = useTheme();
  return <Text maxFontSizeMultiplier={1.4} {...rest} style={[V[v], { color: c[color], textAlign: center ? "center" : START }, style]} />;
}
