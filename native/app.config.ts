import type { ExpoConfig } from "expo/config";

/**
 * The TPAC phone app (React Native). Every screen is native; data comes from the same server and database
 * as thetpac.com through /api/app/rpc and Supabase.
 * Build settings come from the environment (GitHub Actions), never from files in this public repo.
 */
const SITE = process.env.TPAC_SITE_URL || "https://thetpac.com";
const VERSION = process.env.TPAC_VERSION || "1.0.0";
const BUILD = process.env.TPAC_BUILD || "1";

const config: ExpoConfig = {
  name: "TPAC",
  slug: "tpac",
  scheme: "tpac",
  version: VERSION,
  orientation: "portrait",
  icon: "./assets/icon.png",
  userInterfaceStyle: "automatic",
  backgroundColor: "#FBFAF7",
  ios: {
    bundleIdentifier: "com.thetpac.app",
    buildNumber: BUILD,
    supportsTablet: false,
    associatedDomains: ["applinks:thetpac.com", "applinks:www.thetpac.com", "webcredentials:thetpac.com"],
    entitlements: { "aps-environment": "production" },
    infoPlist: {
      CFBundleDevelopmentRegion: "ar",
      CFBundleLocalizations: ["ar", "en"],
      ITSAppUsesNonExemptEncryption: false,
      UIBackgroundModes: ["remote-notification"],
    },
  },
  android: {
    package: "com.thetpac.app",
    versionCode: 1000 + Number(BUILD), // above the old web-shell builds
    adaptiveIcon: {
      foregroundImage: "./assets/adaptive-foreground.png",
      backgroundImage: "./assets/adaptive-background.png",
    },
    ...(process.env.GOOGLE_SERVICES_FILE ? { googleServicesFile: process.env.GOOGLE_SERVICES_FILE } : {}),
    permissions: ["POST_NOTIFICATIONS"],
    blockedPermissions: ["android.permission.RECORD_AUDIO"],
    intentFilters: [
      {
        action: "VIEW",
        autoVerify: true,
        data: [
          { scheme: "https", host: "thetpac.com" },
          { scheme: "https", host: "www.thetpac.com" },
        ],
        category: ["BROWSABLE", "DEFAULT"],
      },
    ],
  },
  web: { output: "single", bundler: "metro", favicon: "./assets/icon.png" },
  plugins: [
    "expo-router",
    [
      "expo-splash-screen",
      {
        // plain black: the logo reveal video plays right after it (src/components/intro.tsx)
        backgroundColor: "#000000",
        image: "./assets/splash-blank.png",
        imageWidth: 8,
        dark: { backgroundColor: "#000000", image: "./assets/splash-blank.png" },
      },
    ],
    "expo-secure-store",
    ["expo-localization", { supportsRTL: true }],
    "expo-sharing",
    [
      "expo-notifications",
      { icon: "./assets/notification-icon.png", color: "#376352", defaultChannel: "orders" },
    ],
    [
      "expo-image-picker",
      {
        photosPermission: "TPAC يحتاج صورك حتى ترفع تصميمك أو صورة تقييمك.",
        cameraPermission: "TPAC يحتاج الكاميرا حتى تصوّر تصميمك.",
        microphonePermission: false,
      },
    ],
    "expo-web-browser",
  ],
  experiments: { reactCompiler: true },
  extra: { siteUrl: SITE },
};

export default config;
