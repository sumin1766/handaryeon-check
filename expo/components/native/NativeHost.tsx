import { Platform } from "react-native";
import { Host } from "@expo/ui";
import type { ComponentProps } from "react";

import { useAppColorScheme, useThemeColors } from "@/lib/theme";

type NativeHostProps = ComponentProps<typeof Host>;

/** Expo UI's Host tinted with the app's primary color (SwiftUI tint, Material palette, web stand-ins). */
export function NativeHost({
  seedColor,
  colorScheme,
  ...props
}: NativeHostProps) {
  const colors = useThemeColors();
  const scheme = useAppColorScheme();
  return (
    <Host
      ignoreSafeArea={Platform.OS === "ios" && props.matchContents ? "all" : undefined}
      seedColor={seedColor ?? colors.primary}
      colorScheme={colorScheme ?? scheme}
      {...props}
    />
  );
}
