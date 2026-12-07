import { useColorScheme } from "react-native";
import { useSettings } from "./settings";

/** TPAC colours (same as thetpac.com): pine, amber, paper, ink. */
const light = {
  bg: "#FBFAF7",
  surface: "#FFFFFF",
  bone: "#F1EEE8",
  stone: "#E3DFD6",
  ink: "#0C1210",
  mute: "#5F6663",
  line: "#E4E0D8",
  pine: "#376352",
  pineDeep: "#24433A",
  pineSoft: "#DFEAE4",
  amber: "#E3963C",
  amberDeep: "#B86F1C",
  amberSoft: "#FBEBD7",
  danger: "#C0392B",
  dangerSoft: "#F8E1DE",
  success: "#2E7D4F",
  onPine: "#FFFFFF",
  bar: "#0F1513",
  barIcon: "#8D9792",
  barActive: "#FFFFFF",
  overlay: "rgba(12,18,16,0.45)",
  skeleton: "#ECE8E1",
};
export type Palette = typeof light;

const dark: Palette = {
  bg: "#0F1513",
  surface: "#151D1A",
  bone: "#19211E",
  stone: "#252E2A",
  ink: "#F2EFE9",
  mute: "#A2AAA6",
  line: "#28312D",
  pine: "#5FA88A",
  pineDeep: "#8FCAB0",
  pineSoft: "#1B2A24",
  amber: "#E3963C",
  amberDeep: "#EBA655",
  amberSoft: "#3A2A17",
  danger: "#EF6B5B",
  dangerSoft: "#3A1E1A",
  success: "#4CC283",
  onPine: "#0F1513",
  bar: "#1E2824",
  barIcon: "#8D9792",
  barActive: "#FFFFFF",
  overlay: "rgba(0,0,0,0.6)",
  skeleton: "#1E2724",
};

export const fonts = {
  display: "Cairo_800ExtraBold",
  displayBold: "Cairo_700Bold",
  body: "ReadexPro_400Regular",
  medium: "ReadexPro_500Medium",
  semibold: "ReadexPro_600SemiBold",
};

export const radius = { sm: 10, md: 16, lg: 22, xl: 28, pill: 999 };
export const space = (n: number) => n * 4;

export function useTheme() {
  const pref = useSettings((s) => s.theme);
  const system = useColorScheme();
  const scheme = pref === "system" ? (system === "dark" ? "dark" : "light") : pref;
  return { c: scheme === "dark" ? dark : light, scheme } as const;
}
