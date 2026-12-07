import { Redirect } from "expo-router";
import { Tabs } from "expo-router/tabs";
import { useSettings } from "@/lib/settings";
import { TabBar } from "@/components/tab-bar";
import { useTheme } from "@/lib/theme";

export default function TabsLayout() {
  const { c } = useTheme();
  const onboarded = useSettings((s) => s.onboarded);
  // first launch: the welcome slides (links that open a product or an order go straight there)
  if (!onboarded) return <Redirect href="/welcome" />;
  return (
    <Tabs tabBar={(p) => <TabBar {...p} />} screenOptions={{ headerShown: false, sceneStyle: { backgroundColor: c.bg }, animation: "shift" }}>
      <Tabs.Screen name="index" />
      <Tabs.Screen name="shop" />
      <Tabs.Screen name="design" />
      <Tabs.Screen name="wishlist" />
      <Tabs.Screen name="profile" />
    </Tabs>
  );
}
