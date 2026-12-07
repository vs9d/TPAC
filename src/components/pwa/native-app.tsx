"use client";
import { useEffect } from "react";
import { useRouter } from "next/navigation";
import { useI18n } from "@/components/i18n-provider";
import { toast } from "@/components/ui/toast";
import { enableAppPush, isNativeApp, nativePlatform, savedAppToken } from "@/lib/native-app";

const SITE_HOSTS = /(^|\.)thetpac\.com$/i;

/** A link or a notification's url → the in-app path (only for TPAC's own pages). */
export function appPath(url: string | undefined | null): string | null {
  if (!url) return null;
  if (url.startsWith("/") && !url.startsWith("//")) return url;
  // the app's own links: tpac://open/ar/product/x → /ar/product/x
  const own = /^tpac:\/\/open(\/[^\s]*)?$/i.exec(url);
  if (own) return own[1] && !own[1].startsWith("//") ? own[1] : "/";
  try {
    const u = new URL(url);
    return SITE_HOSTS.test(u.hostname) ? `${u.pathname}${u.search}${u.hash}` || "/" : null;
  } catch {
    return null;
  }
}

/**
 * Runs once inside the TPAC phone app (nothing in a browser): hides the splash screen, makes the Android
 * back button go back, opens thetpac.com links and tapped notifications on the right page, shows
 * notifications that arrive while the app is open, and keeps this phone's notification token up to date.
 */
export function NativeAppBridge() {
  const router = useRouter();
  const { locale } = useI18n();

  useEffect(() => {
    if (!isNativeApp()) return;
    document.documentElement.classList.add("native-app", `native-${nativePlatform()}`);
    const off: Promise<{ remove: () => Promise<void> }>[] = [];
    let alive = true;
    (async () => {
      const [{ App }, { SplashScreen }, { PushNotifications }] = await Promise.all([
        import("@capacitor/app"), import("@capacitor/splash-screen"), import("@capacitor/push-notifications"),
      ]);
      if (!alive) return;
      void SplashScreen.hide().catch(() => undefined);
      off.push(App.addListener("backButton", ({ canGoBack }) => {
        if (canGoBack) window.history.back();
        else void App.minimizeApp();
      }));
      // a thetpac.com link opened from WhatsApp / Instagram / Safari
      off.push(App.addListener("appUrlOpen", ({ url }) => {
        const p = appPath(url);
        if (p) router.push(p);
      }));
      // a tapped notification
      off.push(PushNotifications.addListener("pushNotificationActionPerformed", ({ notification }) => {
        const p = appPath((notification.data as { url?: string } | undefined)?.url);
        if (p) router.push(p);
      }));
      // Android doesn't show a notification while the app is open: show it in the page
      if (nativePlatform() === "android") {
        off.push(PushNotifications.addListener("pushNotificationReceived", (n) => {
          if (n.title) toast.success(n.body ? `${n.title} — ${n.body}` : n.title);
        }));
      }
      // already allowed: refresh the token (it can change) and tie it to whoever is signed in now
      if (savedAppToken()) void enableAppPush(locale, false).catch(() => undefined);
    })().catch((e) => console.error("app bridge", e));
    return () => {
      alive = false;
      off.forEach((h) => void h.then((x) => x.remove()));
    };
  }, [router, locale]);

  return null;
}
