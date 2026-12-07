import { FlatList, RefreshControl, useWindowDimensions, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { router } from "expo-router";
import { Heart } from "lucide-react-native";
import { useWishlist } from "@/lib/wishlist";
import { useCardsByIds } from "@/lib/cards";
import { useSession } from "@/lib/session";
import { useI18n } from "@/lib/i18n";
import { useTheme } from "@/lib/theme";
import { formatNumber } from "@/lib/format";
import { T } from "@/components/ui/text";
import { Empty } from "@/components/ui/empty";
import { ProductGridSkeleton } from "@/components/ui/skeleton";
import { ProductCard } from "@/components/product-card";
import { CartButton } from "@/components/cart-button";
import { ErrorState } from "@/components/state";
import { Pressy } from "@/components/ui/pressy";
import { TAB_BAR_SPACE } from "@/components/tab-bar";

/** Wishlist tab: the account's favourites (same list as the website), or the phone's list for guests. */
export default function Wishlist() {
  const insets = useSafeAreaInsets();
  const { width } = useWindowDimensions();
  const { c } = useTheme();
  const { t, locale, isAr } = useI18n();
  const ids = useWishlist((s) => s.ids);
  const pull = useWishlist((s) => s.pull);
  const signedIn = useSession((s) => !!s.me);
  const q = useCardsByIds(ids);
  const items = ids.length ? q.data ?? [] : [];
  const w = (Math.min(width, 900) - 16 * 2 - 12) / 2;

  return (
    <View style={{ flex: 1, backgroundColor: c.bg, paddingTop: insets.top }}>
      <View style={{ flexDirection: "row", alignItems: "center", paddingHorizontal: 16, paddingVertical: 10, gap: 12 }}>
        <View style={{ flex: 1 }}>
          <T v="display">{t.account.favorites}</T>
          {items.length ? <T v="small" color="mute">{isAr ? `${formatNumber(items.length, locale)} قطعة` : `${items.length} items`}</T> : null}
        </View>
        <CartButton />
      </View>
      {!ids.length ? (
        <Empty icon={Heart} title={t.account.noFavorites} body={isAr ? "اضغط ♡ على أي قطعة تعجبك حتى تلگاها هنا." : "Tap ♡ on anything you like to keep it here."} action={t.common.shopNow} onAction={() => router.push("/shop")} tone="amber" />
      ) : q.isLoading ? (
        <ProductGridSkeleton />
      ) : q.isError && !q.data ? (
        <ErrorState onRetry={() => void q.refetch()} />
      ) : (
        <FlatList
          testID="wishlist"
          data={items}
          keyExtractor={(p) => p.id}
          numColumns={2}
          columnWrapperStyle={{ gap: 12, paddingHorizontal: 16 }}
          contentContainerStyle={{ gap: 20, paddingTop: 8, paddingBottom: TAB_BAR_SPACE + insets.bottom }}
          renderItem={({ item }) => <ProductCard p={item} width={w} />}
          refreshControl={<RefreshControl refreshing={q.isRefetching} onRefresh={() => void (signedIn ? pull() : q.refetch())} tintColor={c.pine} colors={[c.pine]} />}
          ListFooterComponent={!signedIn ? (
            <Pressy onPress={() => router.push("/account/login")} style={{ marginHorizontal: 16, marginTop: 8, padding: 16, borderRadius: 18, backgroundColor: c.pineSoft }}>
              <T v="small">{isAr ? "سجّل دخولك حتى تنحفظ المفضّلة بحسابك وتلگاها بالموقع وبأي موبايل." : "Sign in to keep your favourites in your account — on the website and any phone."}</T>
            </Pressy>
          ) : undefined}
        />
      )}
    </View>
  );
}
