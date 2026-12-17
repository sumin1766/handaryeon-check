import type { AndroidSymbol, SFSymbol } from "expo-symbols";
import { SymbolView } from "expo-symbols";
import type { ReactNode } from "react";
import { type ColorValue, Pressable, View } from "react-native";

import { Button } from "@/components/ui/Button";
import { Text } from "@/components/ui/Text";
import { symbolProps } from "@/lib/symbols";
import { useThemeColors } from "@/lib/theme";
import { cn } from "@/lib/utils";

export function Icon({ sf, md, size = 20, color }: { sf: SFSymbol; md: AndroidSymbol; size?: number; color?: ColorValue }) {
  const c = useThemeColors();
  return <SymbolView {...symbolProps(sf, { android: md })} size={size} tintColor={color ?? c.mutedForeground} />;
}

/** The screen's own title, set large at the top of a tab. */
export function ScreenTitle({ title, caption }: { title: string; caption?: string | null }) {
  return (
    <View className="gap-inline pb-item pt-inset">
      {caption ? <Text className="text-[13px] font-medium text-primary">{caption}</Text> : null}
      <Text accessibilityRole="header" className="text-[34px] font-bold leading-[41px] text-foreground">
        {title}
      </Text>
    </View>
  );
}

export function SectionTitle({ children }: { children: string }) {
  return (
    <Text accessibilityRole="header" className="pb-item text-[13px] font-semibold text-muted-foreground">
      {children}
    </Text>
  );
}

type Tone = "neutral" | "good" | "warn" | "accent";
const toneBox: Record<Tone, string> = {
  neutral: "bg-secondary",
  good: "bg-emerald-100 dark:bg-emerald-950",
  warn: "bg-amber-100 dark:bg-amber-950",
  accent: "bg-primary/15",
};
const toneText: Record<Tone, string> = {
  neutral: "text-muted-foreground",
  good: "text-emerald-800 dark:text-emerald-300",
  warn: "text-amber-900 dark:text-amber-300",
  accent: "text-primary",
};

export function Badge({ children, tone = "neutral" }: { children: string; tone?: Tone }) {
  return (
    <View className={cn("rounded-full px-stack py-inline", toneBox[tone])}>
      <Text className={cn("text-[13px] font-semibold", toneText[tone])}>{children}</Text>
    </View>
  );
}

/** A group of rows on one surface; rows inside are separated by hairlines. */
export function Group({ children, className }: { children: ReactNode; className?: string }) {
  return <View className={cn("overflow-hidden rounded-card bg-card", className)}>{children}</View>;
}

export function Divider() {
  return <View className="ml-inset h-hairline bg-border" />;
}

export function InfoRow({ label, value, onPress, trailing }: { label: string; value?: string; onPress?: () => void; trailing?: ReactNode }) {
  const body = (
    <View className="min-h-[52px] flex-row items-center gap-item px-inset py-item">
      <Text className="text-[15px] text-muted-foreground">{label}</Text>
      <Text className={cn("flex-1 text-right text-[17px]", onPress ? "text-primary" : "text-foreground")}>{value ?? ""}</Text>
      {trailing}
    </View>
  );
  if (!onPress) return body;
  return (
    <Pressable accessibilityRole="button" accessibilityLabel={`${label} ${value ?? ""}`} onPress={onPress} className="active:bg-secondary">
      {body}
    </Pressable>
  );
}

export function NavRow({ title, detail, icon, onPress }: { title: string; detail?: string; icon?: ReactNode; onPress: () => void }) {
  return (
    <Pressable accessibilityRole="button" onPress={onPress} className="min-h-[52px] flex-row items-center gap-item px-inset py-item active:bg-secondary">
      {icon}
      <View className="flex-1 gap-inline">
        <Text className="text-[17px] text-foreground">{title}</Text>
        {detail ? <Text className="text-[13px] text-muted-foreground">{detail}</Text> : null}
      </View>
      <Icon sf="chevron.right" md="chevron_right" size={16} />
    </Pressable>
  );
}

/** Placeholder rows in the shape of a list while it loads. */
export function SkeletonRows({ count = 6 }: { count?: number }) {
  return (
    <View className="gap-item" accessibilityLabel="불러오는 중">
      {Array.from({ length: count }, (_, i) => (
        <View key={i} className="min-h-[64px] justify-center gap-stack rounded-card bg-card px-inset">
          <View className="h-[14px] w-1/2 rounded-full bg-muted" />
          <View className="h-[10px] w-1/3 rounded-full bg-muted" />
        </View>
      ))}
    </View>
  );
}

export function LoadFailed({ what, onRetry }: { what: string; onRetry: () => void }) {
  return (
    <View className="items-center gap-item rounded-card bg-card p-margin">
      <Text className="text-center text-[15px] text-muted-foreground">{what}을(를) 불러오지 못했습니다.</Text>
      <Button variant="tinted" onPress={onRetry}>
        다시 시도
      </Button>
    </View>
  );
}

export function Notice({ children }: { children: string }) {
  return (
    <View className="rounded-card bg-secondary p-inset">
      <Text className="text-[15px] text-muted-foreground">{children}</Text>
    </View>
  );
}

/** One choice out of a short set, as wrapping chips: the picked one is filled. */
export function Chips<T extends string>({ options, value, onChange }: { options: { value: T; label: string }[]; value: T; onChange: (value: T) => void }) {
  return (
    <View className="flex-row flex-wrap gap-stack">
      {options.map((o) => {
        const on = o.value === value;
        return (
          <Pressable
            key={o.value}
            accessibilityRole="button"
            accessibilityState={{ selected: on }}
            onPress={() => onChange(o.value)}
            className={cn("min-h-[44px] min-w-[44px] items-center justify-center rounded-control px-inset", on ? "bg-primary active:bg-primary/90" : "bg-secondary active:bg-muted")}
          >
            <Text className={cn("text-[15px]", on ? "font-semibold text-primary-foreground" : "text-foreground")}>{o.label}</Text>
          </Pressable>
        );
      })}
    </View>
  );
}
