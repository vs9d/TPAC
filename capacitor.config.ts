import type { CapacitorConfig } from "@capacitor/cli";

/**
 * The TPAC app for iPhone and Android. It shows the live store (thetpac.com), so every change on the
 * site reaches the app at once, without a new App Store / Google Play release. The app adds what a
 * website can't: real push notifications, the share sheet, links that open in the app, the back button.
 * Only the app's own icon, name and native settings need a new build.
 */
const config: CapacitorConfig = {
  appId: "com.thetpac.app",
  appName: "TPAC",
  // shown only if the site can't be reached (no internet): a branded "try again" page
  webDir: "mobile/www",
  server: {
    url: "https://thetpac.com/ar?source=app",
    errorPath: "offline.html",
    // pages that stay inside the app; any other link opens in Safari / the browser / WhatsApp
    allowNavigation: ["thetpac.com", "www.thetpac.com", "wayl.io", "*.wayl.io", "thewayl.com", "*.thewayl.com"],
  },
  // the site reads this to know it's inside the app (hides "install the app", uses native notifications)
  appendUserAgent: "TPACApp/1",
  backgroundColor: "#fbfaf7",
  ios: { contentInset: "never", scheme: "TPAC", limitsNavigationsToAppBoundDomains: false },
  android: { allowMixedContent: false },
  plugins: {
    SplashScreen: { launchShowDuration: 1500, launchAutoHide: true, backgroundColor: "#fbfaf7", showSpinner: false, androidScaleType: "CENTER_INSIDE" },
    PushNotifications: { presentationOptions: ["badge", "sound", "alert"] },
    // the page sits between the status bar and the bottom bar (the site isn't drawn under them); light / dark follows the phone
    SystemBars: { insetsHandling: "native", style: "DEFAULT" },
  },
};

export default config;
