import { useEffect, useRef } from "react";
import { Platform } from "react-native";
import * as Notifications from "expo-notifications";
import { rpc } from "@/lib/api";
import { useSession } from "@/lib/session";
import { useSettings } from "@/lib/settings";
import { openLink } from "@/lib/links";
import { pushToken } from "@/lib/push";

Notifications.setNotificationHandler({
  handleNotification: async () => ({ shouldShowBanner: true, shouldShowList: true, shouldPlaySound: true, shouldSetBadge: false }),
});

/** The link a notification carries: FCM puts it in data.url, APNs at the payload's top level (also data.url in Expo). */
function linkOf(n: Notifications.Notification): string | null {
  const d = (n.request.content.data ?? {}) as Record<string, unknown>;
  const u = d.url ?? (d.body as Record<string, unknown> | undefined)?.url;
  return typeof u === "string" && u ? u : null;
}

/** Phone-level effects: this account's notification token, and opening the screen a notification points to. */
export function AppEffects() {
  const status = useSession((s) => s.status);
  const userId = useSession((s) => s.me?.id ?? null);
  const locale = useSettings((s) => s.locale);
  const handled = useRef<string | null>(null);

  // Save the phone's token for the signed-in account (asks for permission once, after sign-in — never at first launch).
  useEffect(() => {
    if (status !== "signed_in" || !userId) return;
    let off = false;
    void (async () => {
      const token = await pushToken(true);
      if (!token || off) return;
      await rpc("push.saveAppPushToken", { token, platform: Platform.OS === "ios" ? "ios" : "android", locale }).catch(() => undefined);
    })();
    return () => { off = true; };
  }, [status, userId, locale]);

  // Tapping a notification opens its screen — also when it started the app.
  useEffect(() => {
    if (Platform.OS === "web") return; // phones only (the web preview has no notification taps)
    const open = (r: Notifications.NotificationResponse | null) => {
      if (!r || handled.current === r.notification.request.identifier) return;
      handled.current = r.notification.request.identifier;
      const link = linkOf(r.notification);
      if (link) setTimeout(() => openLink(link, "/account/notifications"), 50);
    };
    open(Notifications.getLastNotificationResponse());
    const sub = Notifications.addNotificationResponseReceivedListener(open);
    return () => sub.remove();
  }, []);

  return null;
}
