import * as Font from "expo-font";

/**
 * The studio's fonts: the same 25 families (and labels) as the website's studio, so the production sheet
 * finds the font by its label and prints the text exactly as designed. Each weight loads the first time it is used.
 */
export interface StudioFont { label: string; labelAr?: string; group: "arabic" | "latin"; weights: 1 | 2 }
export const STUDIO_FONTS: StudioFont[] = [
  { label: "Cairo", labelAr: "كايرو", group: "arabic", weights: 2 },
  { label: "Tajawal", labelAr: "تجوال", group: "arabic", weights: 2 },
  { label: "Almarai", labelAr: "المراعي", group: "arabic", weights: 2 },
  { label: "Changa", labelAr: "شانغا", group: "arabic", weights: 2 },
  { label: "Lalezar", labelAr: "لاله زار", group: "arabic", weights: 1 },
  { label: "Reem Kufi", labelAr: "ريم كوفي", group: "arabic", weights: 2 },
  { label: "Aref Ruqaa", labelAr: "عارف رقعة", group: "arabic", weights: 2 },
  { label: "Amiri", labelAr: "أميري", group: "arabic", weights: 2 },
  { label: "El Messiri", labelAr: "المسيري", group: "arabic", weights: 2 },
  { label: "Marhey", labelAr: "مرحي", group: "arabic", weights: 2 },
  { label: "Rakkas", labelAr: "رقّاص", group: "arabic", weights: 1 },
  { label: "Alexandria", labelAr: "الإسكندرية", group: "arabic", weights: 2 },
  { label: "Noto Kufi Arabic", labelAr: "نوتو كوفي", group: "arabic", weights: 2 },
  { label: "Bebas Neue", group: "latin", weights: 1 },
  { label: "Anton", group: "latin", weights: 1 },
  { label: "Oswald", group: "latin", weights: 2 },
  { label: "Montserrat", group: "latin", weights: 2 },
  { label: "Playfair Display", group: "latin", weights: 2 },
  { label: "Pacifico", group: "latin", weights: 1 },
  { label: "Lobster", group: "latin", weights: 1 },
  { label: "Permanent Marker", group: "latin", weights: 1 },
  { label: "Bangers", group: "latin", weights: 1 },
  { label: "Black Ops One", group: "latin", weights: 1 },
  { label: "Staatliches", group: "latin", weights: 1 },
  { label: "Righteous", group: "latin", weights: 1 },
];

/* eslint-disable @typescript-eslint/no-require-imports */
const FILES: Record<string, number> = {
  "Cairo|400": require("@expo-google-fonts/cairo/400Regular/Cairo_400Regular.ttf"),
  "Cairo|700": require("@expo-google-fonts/cairo/700Bold/Cairo_700Bold.ttf"),
  "Tajawal|400": require("@expo-google-fonts/tajawal/400Regular/Tajawal_400Regular.ttf"),
  "Tajawal|700": require("@expo-google-fonts/tajawal/700Bold/Tajawal_700Bold.ttf"),
  "Almarai|400": require("@expo-google-fonts/almarai/400Regular/Almarai_400Regular.ttf"),
  "Almarai|700": require("@expo-google-fonts/almarai/700Bold/Almarai_700Bold.ttf"),
  "Changa|400": require("@expo-google-fonts/changa/400Regular/Changa_400Regular.ttf"),
  "Changa|700": require("@expo-google-fonts/changa/700Bold/Changa_700Bold.ttf"),
  "Lalezar|400": require("@expo-google-fonts/lalezar/400Regular/Lalezar_400Regular.ttf"),
  "Reem Kufi|400": require("@expo-google-fonts/reem-kufi/400Regular/ReemKufi_400Regular.ttf"),
  "Reem Kufi|700": require("@expo-google-fonts/reem-kufi/700Bold/ReemKufi_700Bold.ttf"),
  "Aref Ruqaa|400": require("@expo-google-fonts/aref-ruqaa/400Regular/ArefRuqaa_400Regular.ttf"),
  "Aref Ruqaa|700": require("@expo-google-fonts/aref-ruqaa/700Bold/ArefRuqaa_700Bold.ttf"),
  "Amiri|400": require("@expo-google-fonts/amiri/400Regular/Amiri_400Regular.ttf"),
  "Amiri|700": require("@expo-google-fonts/amiri/700Bold/Amiri_700Bold.ttf"),
  "El Messiri|400": require("@expo-google-fonts/el-messiri/400Regular/ElMessiri_400Regular.ttf"),
  "El Messiri|700": require("@expo-google-fonts/el-messiri/700Bold/ElMessiri_700Bold.ttf"),
  "Marhey|400": require("@expo-google-fonts/marhey/400Regular/Marhey_400Regular.ttf"),
  "Marhey|700": require("@expo-google-fonts/marhey/700Bold/Marhey_700Bold.ttf"),
  "Rakkas|400": require("@expo-google-fonts/rakkas/400Regular/Rakkas_400Regular.ttf"),
  "Alexandria|400": require("@expo-google-fonts/alexandria/400Regular/Alexandria_400Regular.ttf"),
  "Alexandria|700": require("@expo-google-fonts/alexandria/700Bold/Alexandria_700Bold.ttf"),
  "Noto Kufi Arabic|400": require("@expo-google-fonts/noto-kufi-arabic/400Regular/NotoKufiArabic_400Regular.ttf"),
  "Noto Kufi Arabic|700": require("@expo-google-fonts/noto-kufi-arabic/700Bold/NotoKufiArabic_700Bold.ttf"),
  "Bebas Neue|400": require("@expo-google-fonts/bebas-neue/400Regular/BebasNeue_400Regular.ttf"),
  "Anton|400": require("@expo-google-fonts/anton/400Regular/Anton_400Regular.ttf"),
  "Oswald|400": require("@expo-google-fonts/oswald/400Regular/Oswald_400Regular.ttf"),
  "Oswald|700": require("@expo-google-fonts/oswald/700Bold/Oswald_700Bold.ttf"),
  "Montserrat|400": require("@expo-google-fonts/montserrat/400Regular/Montserrat_400Regular.ttf"),
  "Montserrat|700": require("@expo-google-fonts/montserrat/700Bold/Montserrat_700Bold.ttf"),
  "Playfair Display|400": require("@expo-google-fonts/playfair-display/400Regular/PlayfairDisplay_400Regular.ttf"),
  "Playfair Display|700": require("@expo-google-fonts/playfair-display/700Bold/PlayfairDisplay_700Bold.ttf"),
  "Pacifico|400": require("@expo-google-fonts/pacifico/400Regular/Pacifico_400Regular.ttf"),
  "Lobster|400": require("@expo-google-fonts/lobster/400Regular/Lobster_400Regular.ttf"),
  "Permanent Marker|400": require("@expo-google-fonts/permanent-marker/400Regular/PermanentMarker_400Regular.ttf"),
  "Bangers|400": require("@expo-google-fonts/bangers/400Regular/Bangers_400Regular.ttf"),
  "Black Ops One|400": require("@expo-google-fonts/black-ops-one/400Regular/BlackOpsOne_400Regular.ttf"),
  "Staatliches|400": require("@expo-google-fonts/staatliches/400Regular/Staatliches_400Regular.ttf"),
  "Righteous|400": require("@expo-google-fonts/righteous/400Regular/Righteous_400Regular.ttf"),
};

export const fontByLabel = (label?: string) => STUDIO_FONTS.find((f) => f.label === label || f.labelAr === label) ?? STUDIO_FONTS[0]!;
/** The weight actually available (single-weight families only have 400). */
export const weightOf = (f: StudioFont, w?: string | number) => (f.weights === 2 && (w === "bold" || Number(w) >= 600) ? 700 : 400);
/** The family name registered with the app for a label + weight. */
export const familyOf = (label: string, w: 400 | 700) => `tp-${label.replace(/\s+/g, "")}-${w}`;

const loaded = new Set<string>();
export async function loadFont(label: string, w: 400 | 700): Promise<string> {
  const fam = familyOf(label, w);
  if (loaded.has(fam)) return fam;
  const file = FILES[`${label}|${w}`] ?? FILES[`${label}|400`];
  if (file) {
    try {
      await Font.loadAsync({ [fam]: file });
    } catch {
      /* falls back to the system font */
    }
  }
  loaded.add(fam);
  return fam;
}
export const isFontLoaded = (label: string, w: 400 | 700) => loaded.has(familyOf(label, w));
