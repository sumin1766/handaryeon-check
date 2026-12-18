import { CampBackground } from "@/components/app/CampBackground";
import { useRef, useState } from "react";
import { ActivityIndicator, KeyboardAvoidingView, Platform, ScrollView, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { Button } from "@/components/ui/Button";
import { Input } from "@/components/ui/Input";
import { Text } from "@/components/ui/Text";
import { readable } from "@/lib/layout";
import { signIn } from "@/lib/session";
import { useThemeColors } from "@/lib/theme";

export function LoginScreen() {
  const insets = useSafeAreaInsets();
  const colors = useThemeColors();
  const [password, setPassword] = useState("");
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<string | null>(null);

  const submitting = useRef(false);
  const submit = async () => {
    if (!password || submitting.current) return;
    submitting.current = true;
    setBusy(true);
    setMessage(null);
    const failure = await signIn(password);
    submitting.current = false;
    setBusy(false);
    if (failure) setMessage(failure);
  };

  return (
    <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === "ios" ? "padding" : "height"} className="bg-background">
      <CampBackground drift />
      <ScrollView
        keyboardShouldPersistTaps="handled"
        contentContainerStyle={{ flexGrow: 1, justifyContent: "center", paddingTop: insets.top, paddingBottom: insets.bottom + 20, paddingHorizontal: 20 }}
      >
        <View style={readable} className="gap-group">
          <View className="gap-stack">
            <Text className="text-[15px] font-semibold text-primary">STAFF</Text>
            <Text accessibilityRole="header" className="text-[34px] font-extrabold leading-[41px] text-foreground">
              한다련 캠프
            </Text>
          </View>
          <View className="gap-item">
            <Input
              value={password}
              editable={!busy}
              onChangeText={(v) => { setPassword(v); setMessage(null); }}
              placeholder="비밀번호"
              secureTextEntry
              autoCapitalize="none"
              autoCorrect={false}
              textContentType="password"
              returnKeyType="go"
              onSubmitEditing={submit}
              accessibilityLabel="비밀번호"
              className="min-h-[52px] bg-card text-[17px]"
            />
            {message ? <Text className="text-[15px] text-destructive">{message}</Text> : null}
            {busy ? (
              <View className="min-h-[52px] items-center justify-center rounded-control bg-primary">
                <ActivityIndicator color={colors.primaryForeground} />
              </View>
            ) : (
              <Button className="min-h-[52px]" onPress={submit} disabled={!password}>
                로그인
              </Button>
            )}
          </View>
        </View>
      </ScrollView>
    </KeyboardAvoidingView>
  );
}
