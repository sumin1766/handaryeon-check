import { useRef, useState } from "react";
import { View, type GestureResponderEvent } from "react-native";
import { tick } from "@/lib/haptics";
import { makeRateStepFeedback, incrementRate, rateFromTrackPosition, RATE_SLIDER_INSET } from "@/lib/rate-slider";
import { useAppColorScheme, useThemeColors } from "@/lib/theme";

export type RateSliderProps = {
  label: string;
  value: number;
  onChange: (value: number) => void;
  disabled?: boolean;
};

/** Native Apple-style capsule slider with continuous drag, a 44pt hit area and 1% detents. */
export function RateSlider({ label, value, onChange, disabled = false }: RateSliderProps) {
  const colors = useThemeColors();
  const dark = useAppColorScheme() === "dark";
  const [width, setWidth] = useState(0);
  const [dragging, setDragging] = useState(false);
  const start = useRef<number | null>(null);
  const previous = useRef(value);
  // Avoid re-creating the responder mid-gesture or triggering vibration on parent renders.
  const feedback = useRef(makeRateStepFeedback(tick));
  if (!dragging) previous.current = value;
  const moveTo = (next: number) => {
    if (disabled || previous.current === next) return;
    const before = previous.current;
    previous.current = next;
    onChange(next);
    feedback.current(before, next);
  };
  const moveFrom = (event: GestureResponderEvent, initial = false) => {
    const { pageX, locationX } = event.nativeEvent;
    if (initial) start.current = pageX - locationX;
    if (start.current == null || !Number.isFinite(pageX)) return;
    const next = rateFromTrackPosition(pageX - start.current, width);
    if (next != null) moveTo(next);
  };
  const stop = () => { start.current = null; setDragging(false); };
  const thumbX = RATE_SLIDER_INSET + Math.max(0, width - 2 * RATE_SLIDER_INSET) * value / 100;
  return <View
    accessible
    accessibilityRole="adjustable"
    accessibilityLabel={label}
    accessibilityValue={{ min: 0, max: 100, now: value, text: `${value}%` }}
    accessibilityState={{ disabled }}
    accessibilityActions={[{ name: "increment", label: "1% 높이기" }, { name: "decrement", label: "1% 낮추기" }]}
    onAccessibilityAction={event => {
      if (event.nativeEvent.actionName === "increment") moveTo(incrementRate(value, 1));
      if (event.nativeEvent.actionName === "decrement") moveTo(incrementRate(value, -1));
    }}
    onLayout={e => setWidth(e.nativeEvent.layout.width)}
    onStartShouldSetResponder={() => !disabled}
    onMoveShouldSetResponder={() => !disabled}
    onResponderGrant={e => { if (!disabled) { setDragging(true); moveFrom(e, true); } }}
    onResponderMove={e => moveFrom(e)}
    onResponderRelease={stop}
    onResponderTerminate={stop}
    onResponderTerminationRequest={() => false}
    style={{ height: 46, justifyContent: "center", opacity: disabled ? 0.45 : 1 }}
  >
    <View pointerEvents="none" style={{ position: "absolute", left: RATE_SLIDER_INSET, right: RATE_SLIDER_INSET,
      height: 8, borderRadius: 4, backgroundColor: dark ? "#514b59" : "#ddd9e3" }}>
      <View style={{ width: `${value}%`, height: 8, borderRadius: 4, backgroundColor: colors.primary }} />
    </View>
    {width > 2 * RATE_SLIDER_INSET ? <View pointerEvents="none" style={{ position: "absolute", left: thumbX - 14,
      width: 28, height: 28, borderRadius: 14, backgroundColor: "#fff", borderWidth: 1, borderColor: dark ? "#b7b0c2" : "#d9d6df",
      shadowColor: "#000", shadowOpacity: dragging ? 0.16 : 0.10, shadowRadius: dragging ? 6 : 3,
      shadowOffset: { height: 2, width: 0 }, elevation: dragging ? 4 : 2, transform: [{ scale: dragging ? 1.08 : 1 }],
    }} /> : null}
  </View>;
}
