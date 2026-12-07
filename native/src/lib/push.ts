import { Platform } from "react-native";
import * as Notifications from "expo-notifications";
import * as Device from "expo-device";
import { kv } from "./storage";

const KEY = "tpac:push-token";

/**
 * The phone's own notification token (FCM on Android, APNs on iPhone) — the server sends to it directly,
 * the same way it does for thetpac.com's other devices. Null on simulators, without permission, or before
 * the Firebase file is added to the Android build.
 */
export async function pushToken(ask: boolean): Promise<string | null> {
  if (Platform.OS === "web" || !Device.isDevice) return null;
  try {
    if (Platform.OS === "android") {
      await Notifications.setNotificationChannelAsync("orders", {
        name: "الطلبات · Orders", importance: Notifications.AndroidImportance.HIGH, lightColor: "#376352", vibrationPattern: [0, 200, 120, 200],
      });
    }
    let perm = await Notifications.getPermissionsAsync();
    if (!perm.granted && ask && perm.canAskAgain) perm = await Notifications.requestPermissionsAsync({ ios: { allowAlert: true, allowBadge: true, allowSound: true } });
    if (!perm.granted) return null;
    const { data } = await Notifications.getDevicePushTokenAsync();
    const token = typeof data === "string" ? data : null;
    if (token) await kv.set(KEY, token);
    return token;
  } catch {
    return null;
  }
}

/** The token saved for the account that is signing out (so it stops getting that account's notifications). */
export const savedPushToken = () => kv.get<string>(KEY);
export const forgetPushToken = () => kv.remove(KEY);
