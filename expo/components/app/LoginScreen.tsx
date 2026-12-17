import { useState } from "react";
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

  const submit = async () => {
    if (!password || busy) return;
    setBusy(true);
    setMessage(null);
    const failure = await signIn(password);
    setBusy(false);
    if (failure) setMessage(failure);
  };

  return (
    <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === "ios" ? "padding" : "height"} className="bg-background">
      <ScrollView
        keyboardShouldPersistTaps="handled"
        contentContainerStyle={{ flexGrow: 1, justifyContent: "center", paddingTop: insets.top, paddingBottom: insets.bottom + 20, paddingHorizontal: 20 }}
      >
        <View style={readable} className="gap-group">
          <View className="gap-stack">
            <Text className="text-[15px] font-semibold text-primary">스태프 전용</Text>
            <Text accessibilityRole="header" className="text-[34px] font-bold leading-[41px] text-foreground">
              한다련 캠프
            </Text>
            <Text className="text-[15px] text-muted-foreground">운영 비밀번호를 입력하면 맡은 역할에 맞는 화면이 열립니다.</Text>
          </View>
          <View className="gap-item">
            <Input
              value={password}
              onChangeText={setPassword}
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
                들어가기
              </Button>
            )}
          </View>
        </View>
      </ScrollView>
    </KeyboardAvoidingView>
  );
}
