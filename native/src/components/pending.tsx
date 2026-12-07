import { View } from "react-native";
import { Hammer } from "lucide-react-native";
import { useTheme } from "@/lib/theme";
import { Header } from "./header";
import { Empty } from "./ui/empty";

/** Temporary screen for a route whose native version lands in a later build phase (never shipped). */
export function Pending({ title }: { title: string }) {
  const { c } = useTheme();
  return (
    <View style={{ flex: 1, backgroundColor: c.bg }}>
      <Header title={title} />
      <Empty icon={Hammer} title={title} body="…" />
    </View>
  );
}
