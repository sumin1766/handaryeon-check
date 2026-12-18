import { documentBridge } from "@/lib/tablet-documents";
import { openDocument } from "./tablet-document-actions";
import { useEffect, useRef, useState } from "react";
import {
  ActivityIndicator,
  BackHandler,
  Linking,
  Platform,
  Pressable,
  Text,
  View,
} from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { SplashScreen } from "expo-router";
import { StatusBar } from "expo-status-bar";
import { WebView } from "react-native-webview";
import { CAMP_URL, campPage } from "@/lib/tablet";

const source = { uri: CAMP_URL };

export function TabletWebsite() {
  const page = useRef<WebView<unknown>>(null);
  const back = useRef(false);
  const [failed, setFailed] = useState(false);
  const [attempt, retry] = useState(0);
  useEffect(() => {
    if (Platform.OS !== "android") return;
    const subscription = BackHandler.addEventListener("hardwareBackPress", () => {
      if (!back.current || !page.current) return false;
      page.current.goBack();
      return true;
    });
    return () => subscription.remove();
  }, []);
  return (
    <SafeAreaView
      style={{ flex: 1, backgroundColor: "#faf7ff" }}
      onLayout={() => SplashScreen.hide()}
    >
      <StatusBar style="dark" />
      {failed ? (
        <View style={{ flex: 1, alignItems: "center", justifyContent: "center", gap: 18 }}>
          <Text style={{ fontSize: 22, fontWeight: "700" }}>한다련 캠프</Text>
          <Text>홈페이지를 열지 못했습니다. 인터넷 연결을 확인해 주세요.</Text>
          <Pressable
            accessibilityRole="button"
            style={{ backgroundColor: "#50398a", padding: 16, borderRadius: 12 }}
            onPress={() => {
              back.current = false;
              retry((n) => n + 1);
              setFailed(false);
            }}
          >
            <Text style={{ color: "white", fontWeight: "600" }}>다시 시도</Text>
          </Pressable>
        </View>
      ) : (
        <WebView<unknown>
          key={attempt}
          ref={page}
          source={source}
          style={{ flex: 1 }}
          contentInsetAdjustmentBehavior="never"
          allowsBackForwardNavigationGestures
          startInLoadingState
          renderLoading={() => (
            <View style={{ position: "absolute", inset: 0, justifyContent: "center" }}>
              <ActivityIndicator size="large" color="#50398a" />
            </View>
          )}
          allowFileAccess={false}
          mixedContentMode="never"
          mediaCapturePermissionGrantType="prompt"
          injectedJavaScript={documentBridge}
          onMessage={({nativeEvent}) => {
            if (campPage(nativeEvent.url)) void openDocument(nativeEvent.data);
          }}
          originWhitelist={["*"]}
          onShouldStartLoadWithRequest={({ url }) => {
            if (campPage(url)) return true;
            if (/^tel:[0-9+() -]+$/i.test(url)) void Linking.openURL(url).catch(() => {});
            return false;
          }}
          onOpenWindow={({ nativeEvent: { targetUrl } }) => {
            if (campPage(targetUrl)) void Linking.openURL(targetUrl).catch(() => {});
          }}
          onNavigationStateChange={(state) => {
            back.current = state.canGoBack;
          }}
          onError={() => setFailed(true)}
          onRenderProcessGone={() => setFailed(true)}
          onContentProcessDidTerminate={() => setFailed(true)}
        />
      )}
    </SafeAreaView>
  );
}
