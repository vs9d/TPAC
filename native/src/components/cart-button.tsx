import { ShoppingBag } from "lucide-react-native";
import { router } from "expo-router";
import { useCart, cartCount } from "@/lib/cart";
import { useI18n } from "@/lib/i18n";
import { IconButton } from "./ui/icon-button";

/** The bag, always one tap away, with its item count. */
export function CartButton({ tone = "surface" }: { tone?: "surface" | "glass" }) {
  const n = useCart((s) => cartCount(s.lines));
  const { t } = useI18n();
  return <IconButton testID="cart-button" icon={ShoppingBag} label={`${t.nav.cart} (${n})`} badge={n} tone={tone} onPress={() => router.push("/cart")} />;
}
