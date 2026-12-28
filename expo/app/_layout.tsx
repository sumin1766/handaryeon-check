// Gesture handler must load before navigation modules (Expo Router requirement).
import { GestureHandlerRootView } from "react-native-gesture-handler";
import "../global.css";
import * as Device from "expo-device";
import * as Orientation from "expo-screen-orientation";
import { TabletWebsite } from "@/components/app/TabletWebsite";
import { usesWebsite } from "@/lib/tablet";
import { applyAppearance, readAppearance } from "@/lib/appearance";
import { Stack, ThemeProvider } from "expo-router";
import { StatusBar } from "expo-status-bar";
import { useLayoutEffect, useState } from "react";
import { Platform } from "react-native";
import { SafeAreaProvider } from "react-native-safe-area-context";

import { useReadySession } from "../lib/session";
import { SessionGate } from "../components/app/SessionGate";
import { LovableApiGate } from "../components/lovable-api-gate";
import { LovablePreviewErrorReporter } from "../components/lovable-preview-error-reporter";
import { isEmbeddedWeb, LovablePreviewSafeArea } from "../components/lovable-preview-safe-area";
import { LovablePreviewTextSelection } from "../components/lovable-preview-text-selection";
import { LovableSimulatorGuard } from "../components/lovable-simulator-guard";
import { platformStackOptions } from "../components/native/stackOptions";
import { OSBridge } from "../components/os/OSBridge";
import { ExpandHost } from "../components/ui/ExpandCard";
import { ReduceMotionSync, useEntranceReady } from "../lib/motion";
import { navigationThemes, useAppColorScheme } from "../lib/theme";
import { ToastHost } from "../components/ui/Toast";

// Only Quick view has a document; the phone's type check has no DOM types.
declare const document: {
  documentElement: { classList: { toggle(token: string, force?: boolean): void } };
};

// A screen opened directly by a reload gets the home screen under it, so back works.
// Resolved from existing routes: an anchor naming a missing route throws on launch.
const homeRoutes =
  __DEV__ && isEmbeddedWeb
    ? require.context("./", true, /^\.\/(?:(?:\([^/]+\)\/)?index|\([^/]+\)\/_layout)\.[jt]sx?$/)
    : null;

/** Returns the route name of the app's home screen, or undefined when there is no single one. */
function findHomeRoute(routeFiles: string[]): string | undefined {
  const groups = routeFiles
    .filter((file) => /\/index\.[jt]sx?$/.test(file))
    .map((file) => /^\.\/(\([^/]+\))\//.exec(file)?.[1]);
  if (groups.includes(undefined)) return "index";
  if (groups.length !== 1) return undefined;
  // A group without its own _layout names its home route "(group)/index".
  const group = groups[0];
  // Expo Router splits an array group such as "(home,search)" into routes named per member.
  if (group?.includes(",")) return undefined;
  return routeFiles.some((file) => file.startsWith(`./${group}/_layout.`)) ? group : `${group}/index`;
}

export const unstable_settings = {
  get anchor() {
    return homeRoutes ? findHomeRoute(homeRoutes.keys()) : undefined;
  },
};

function AppStack() {
  const session = useReadySession();
  return (
    <Stack screenOptions={{ headerShown: false, ...platformStackOptions }}>
      <Stack.Screen name="(tabs)" />
      <Stack.Protected guard={session?.role === "admin"}>
        <Stack.Screen name="notification-history" />
      </Stack.Protected>
      <Stack.Protected guard={session?.role === "admin" || session?.role === "staff"}>
        <Stack.Screen name="orders" />
        <Stack.Screen name="lodging-simulation" />
        <Stack.Screen name="lodging-gender-plan" />
        <Stack.Screen name="order-tools" />
        <Stack.Screen name="places" />
        <Stack.Screen name="bath" />
        <Stack.Screen name="roster-edit/[id]" />
        <Stack.Screen name="prereg-edit/[id]" />
        <Stack.Screen name="prereg-confirm/[id]" />
      </Stack.Protected>
    </Stack>
  );
}

const tablet = usesWebsite(
  Platform.OS, Platform.OS === "ios" && Platform.isPad, Device.deviceType === Device.DeviceType.TABLET,
);

export default function RootLayout() {
  useLayoutEffect(() => {
    if (Platform.OS === "android" && !tablet) {
      void Orientation.lockAsync(Orientation.OrientationLock.PORTRAIT_UP).catch(() => {});
    }
  }, []);
  // The tablet uses the website's own authentication, routes and permission checks.
  if (tablet) return <SafeAreaProvider><TabletWebsite /></SafeAreaProvider>;
  return <PhoneLayout />;
}

function PhoneLayout() {
  const scheme = useAppColorScheme();
  const entranceReady = useEntranceReady();

  const [themeReady, setThemeReady] = useState(false);
  useLayoutEffect(() => {
    let active = true;
    void readAppearance().then((choice) => {
      if (!active) return;
      applyAppearance(choice, false);
      setThemeReady(true);
    });
    return () => { active = false; };
  }, []);

  useLayoutEffect(() => {
    // NativeWind's web store follows the OS while unpinned but only toggles <html>'s `dark` class from set().
    if (Platform.OS !== "web") return;
    document.documentElement.classList.toggle("dark", scheme === "dark");
  }, [scheme]);

  // A few milliseconds on Android and web, while storage answers which screens have had their entrance.
  if (!themeReady || !entranceReady) return null;

  return (
    // Native gesture components need this root, and Expo Router does not provide it.
    <GestureHandlerRootView style={{ flex: 1 }}>
      <SafeAreaProvider>
        <LovablePreviewErrorReporter>
          <LovablePreviewSafeArea>
            <LovableSimulatorGuard>
              <ThemeProvider value={navigationThemes[scheme]}>
                <LovablePreviewTextSelection />
                <ReduceMotionSync />
                <OSBridge />
                <StatusBar style={scheme === "dark" ? "light" : "dark"} />
                <ExpandHost>
                  <LovableApiGate>
                    <SessionGate>
                      <AppStack />
                    </SessionGate>
                  </LovableApiGate>
                </ExpandHost>
                <ToastHost />
              </ThemeProvider>
            </LovableSimulatorGuard>
          </LovablePreviewSafeArea>
        </LovablePreviewErrorReporter>
      </SafeAreaProvider>
    </GestureHandlerRootView>
  );
}
