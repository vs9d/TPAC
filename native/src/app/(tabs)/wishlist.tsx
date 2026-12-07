import { View } from "react-native";
import { T } from "@/components/ui/text";

export default function Screen() {
  return (
    <View style={{ flex: 1, alignItems: "center", justifyContent: "center" }}>
      <T v="display">wishlist</T>
    </View>
  );
}
