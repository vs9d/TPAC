import { WifiOff, CloudOff } from "lucide-react-native";
import { View } from "react-native";
import { useNetInfo } from "@react-native-community/netinfo";
import Animated, { FadeInDown, FadeOutUp } from "react-native-reanimated";
import { useI18n } from "@/lib/i18n";
import { useTheme } from "@/lib/theme";
import { Empty } from "./ui/empty";
import { T } from "./ui/text";

/** Loading failed: explain and offer a retry. */
export function ErrorState({ onRetry, offline }: { onRetry?: () => void; offline?: boolean }) {
  const { t } = useI18n();
  return <Empty icon={offline ? WifiOff : CloudOff} tone="amber" title={offline ? t.app.offlineShort : t.app.errorTitle} body={offline ? t.app.offline : t.app.errorBody} action={onRetry ? t.app.tryAgain : undefined} onAction={onRetry} />;
}

/** Thin bar while the phone has no internet; the app keeps showing saved screens. */
export function OfflineBar() {
  const net = useNetInfo();
  const { c } = useTheme();
  const { t } = useI18n();
  if (net.isConnected !== false) return null;
  return (
    <Animated.View entering={FadeInDown} exiting={FadeOutUp} style={{ backgroundColor: c.amberSoft, paddingVertical: 8, paddingHorizontal: 16, flexDirection: "row", gap: 8, alignItems: "center" }}>
      <WifiOff size={16} color={c.amberDeep} />
      <View style={{ flex: 1 }}>
        <T v="small" style={{ color: c.amberDeep }}>{t.app.offline}</T>
      </View>
    </Animated.View>
  );
}
