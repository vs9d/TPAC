import { useState, type ReactNode } from "react";
import { View } from "react-native";
import { Check, ChevronDown } from "lucide-react-native";
import { useTheme, radius } from "@/lib/theme";
import { T } from "./text";
import { Pressy } from "./pressy";
import { Sheet } from "./sheet";

/** Tickbox row with a title and an explanation. */
export function CheckRow({ on, onToggle, title, body, testID }: { on: boolean; onToggle: () => void; title: string; body?: string; testID?: string }) {
  const { c } = useTheme();
  return (
    <Pressy testID={testID} scale={0.99} onPress={onToggle} accessibilityRole="checkbox" accessibilityState={{ checked: on }} style={{ flexDirection: "row", alignItems: "flex-start", gap: 12, padding: 14, borderRadius: radius.md, borderWidth: 1, borderColor: on ? c.pine : c.line, backgroundColor: c.surface }}>
      <View style={{ width: 24, height: 24, borderRadius: 7, borderWidth: 2, borderColor: on ? c.pine : c.stone, backgroundColor: on ? c.pine : "transparent", alignItems: "center", justifyContent: "center", marginTop: 1 }}>
        {on ? <Check size={15} color={c.onPine} strokeWidth={3} /> : null}
      </View>
      <View style={{ flex: 1, gap: 2 }}>
        <T v="label">{title}</T>
        {body ? <T v="small" color="mute">{body}</T> : null}
      </View>
    </Pressy>
  );
}

/** Selectable card (delivery method, payment method…). */
export function RadioCard({ active, onPress, title, note, right, disabled, testID, icon }: { active: boolean; onPress: () => void; title: string; note?: string; right?: string; disabled?: boolean; testID?: string; icon?: ReactNode }) {
  const { c } = useTheme();
  return (
    <Pressy testID={testID} disabled={disabled} onPress={onPress} accessibilityRole="radio" accessibilityState={{ checked: active, disabled: !!disabled }} style={{ flexDirection: "row", alignItems: "center", gap: 12, padding: 14, borderRadius: radius.md, borderWidth: 1.5, borderColor: active ? c.ink : c.line, backgroundColor: active ? c.bone : c.surface, opacity: disabled ? 0.45 : 1 }}>
      <View style={{ width: 22, height: 22, borderRadius: 11, borderWidth: 2, borderColor: active ? c.ink : c.stone, alignItems: "center", justifyContent: "center" }}>
        {active ? <View style={{ width: 10, height: 10, borderRadius: 5, backgroundColor: c.ink }} /> : null}
      </View>
      {icon}
      <View style={{ flex: 1 }}>
        <T v="label">{title}</T>
        {note ? <T v="small" color="mute">{note}</T> : null}
      </View>
      {right ? <T v="label">{right}</T> : null}
    </Pressy>
  );
}

/** A field that opens a list in a bottom sheet (governorate, status…). */
export function Select<V extends string>({ label, value, options, onChange, placeholder, error, testID }: { label?: string; value: V | ""; options: { value: V; label: string }[]; onChange: (v: V) => void; placeholder: string; error?: string | null; testID?: string }) {
  const { c } = useTheme();
  const [open, setOpen] = useState(false);
  const current = options.find((o) => o.value === value);
  return (
    <View style={{ gap: 6 }}>
      {label ? <T v="label">{label}</T> : null}
      <Pressy testID={testID} scale={0.99} onPress={() => setOpen(true)} style={{ minHeight: 52, borderRadius: radius.md, borderWidth: 1.5, borderColor: error ? c.danger : c.line, backgroundColor: c.surface, paddingHorizontal: 16, flexDirection: "row", alignItems: "center", gap: 8 }}>
        <T v="body" color={current ? "ink" : "mute"} style={{ flex: 1 }}>{current?.label ?? placeholder}</T>
        <ChevronDown size={18} color={c.mute} />
      </Pressy>
      {error ? <T v="small" color="danger">{error}</T> : null}
      <Sheet open={open} onClose={() => setOpen(false)} title={label ?? placeholder}>
        <View style={{ gap: 6 }}>
          {options.map((o) => (
            <Pressy key={o.value} testID={testID ? `${testID}-${o.value}` : undefined} onPress={() => { onChange(o.value); setOpen(false); }} style={{ flexDirection: "row", alignItems: "center", paddingVertical: 14, paddingHorizontal: 12, borderRadius: radius.md, backgroundColor: o.value === value ? c.bone : "transparent" }}>
              <T v="medium" style={{ flex: 1 }}>{o.label}</T>
              {o.value === value ? <Check size={18} color={c.pine} /> : null}
            </Pressy>
          ))}
        </View>
      </Sheet>
    </View>
  );
}
