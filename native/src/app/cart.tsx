import { View } from "react-native";
import { Header } from "@/components/header";

export default function Cart() {
  return <View style={{ flex: 1 }}><Header title="cart" cart={false} /></View>;
}
