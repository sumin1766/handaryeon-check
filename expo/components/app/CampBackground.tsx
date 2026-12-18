import { useEffect, useId } from "react";
import { Platform, StyleSheet, View } from "react-native";
import Animated, {
  cancelAnimation,
  Easing,
  interpolate,
  useAnimatedStyle,
  useSharedValue,
  withRepeat,
  withTiming,
} from "react-native-reanimated";
import Svg, { Defs, LinearGradient, RadialGradient, Rect, Stop } from "react-native-svg";
import { useReduceMotion } from "@/lib/motion";
import { useAppColorScheme } from "@/lib/theme";

// Same ellipses as body::before in src/styles.css, painted back to front.
const layers = [
  [30, 18, 38, 28, "#ffd1eb", 0.6],
  [100, 25, 40, 30, "#b9c5ff", 0.6],
  [50, 0, 45, 35, "#d6bfff", 0.6],
  [85, 5, 55, 40, "#ffb8da", 0.65],
  [15, 0, 60, 45, "#c4a8ff", 0.6],
] as const;

export function CampBackground({ drift = false }: { drift?: boolean }) {
  const light = useAppColorScheme() === "light";
  const prefix = "camp" + useId().replace(/[^a-z0-9]/gi, "");
  const reduced = useReduceMotion();
  const phase = useSharedValue(0);
  useEffect(() => {
    if (!light || !drift || reduced) return;
    phase.value = withRepeat(withTiming(1, { duration: 16000, easing: Easing.inOut(Easing.ease) }), -1, true);
    return () => cancelAnimation(phase);
  }, [light, drift, reduced, phase]);
  const style = useAnimatedStyle(() => ({
    transform: [
      { translateX: interpolate(phase.value, [0, 0.5, 1], [0, -5, 6]) },
      { translateY: interpolate(phase.value, [0, 0.5, 1], [0, 7, -5]) },
      { scale: interpolate(phase.value, [0, 0.5, 1], [1, 1.04, 1.02]) },
    ],
  }));
  return (
    <View pointerEvents="none" style={StyleSheet.absoluteFill} className="overflow-hidden bg-background">
      {light && (
        <Animated.View
          style={[{ position: "absolute", top: "-8%", left: "-6%", width: "112%", height: "116%" }, style]}
        >
          <Svg width="100%" height="100%" viewBox="0 0 100 100" preserveAspectRatio="none">
            <Defs>
              {layers.map(([cx, cy, rx, ry, color, end], i) => (
                <RadialGradient
                  key={i}
                  id={prefix + i}
                  gradientUnits="userSpaceOnUse"
                  cx={cx}
                  cy={cy}
                  {...(Platform.OS === "web"
                    ? { r: rx, gradientTransform: `translate(0 ${cy}) scale(1 ${ry / rx}) translate(0 ${-cy})` }
                    : { rx, ry })}
                >
                  <Stop offset="0" stopColor={color} />
                  <Stop offset={end} stopColor={color} stopOpacity={0} />
                </RadialGradient>
              ))}
              <LinearGradient id={prefix + "fade"} x1="0%" y1="0%" x2="0%" y2="100%">
                <Stop offset="0" stopColor="#fdf7ff" stopOpacity={0} />
                <Stop offset="25%" stopColor="#fdf7ff" stopOpacity={0.25} />
                <Stop offset="50%" stopColor="#fdf7ff" />
              </LinearGradient>
            </Defs>
            {layers.map((_, i) => (
              <Rect key={i} width="100" height="100" fill={`url(#${prefix}${i})`} />
            ))}
            <Rect width="100" height="100" fill={`url(#${prefix}fade)`} />
          </Svg>
        </Animated.View>
      )}
    </View>
  );
}
