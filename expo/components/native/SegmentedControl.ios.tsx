import { Pressable, Text, View } from "react-native";

import { useThemeColors } from "@/lib/theme";
import type { SegmentedControlProps } from "./types";

// Keep scrolling controls in the list's coordinate space. A SwiftUI Picker
// can retain a container inset after leaving and re-entering the viewport.
export function SegmentedControl<T extends string>({ options, value, onChange }: SegmentedControlProps<T>) {
  const c = useThemeColors();
  return (
    <View accessibilityRole="tablist" style={{ flexDirection: "row", backgroundColor: c.muted, padding: 2, borderRadius: 22 }}>
      {options.map(option => {
        const selected = option.value === value;
        return (
          <Pressable
            key={option.value}
            accessibilityRole="button"
            accessibilityLabel={option.label}
            accessibilityState={{ selected }}
            hitSlop={{ top: 4, bottom: 4 }}
            onPress={() => onChange(option.value)}
            style={{
              flex: 1, minHeight: 36, justifyContent: "center", borderRadius: 20,
              paddingHorizontal: 2, paddingVertical: 4,
              backgroundColor: selected ? c.card : "transparent",
            }}
          >
            <Text style={{ textAlign: "center", color: c.foreground, fontSize: 13, fontWeight: selected ? "600" : "400" }}>
              {option.label}
            </Text>
          </Pressable>
        );
      })}
    </View>
  );
}
