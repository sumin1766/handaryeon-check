import { Stack, useLocalSearchParams, useRouter } from "expo-router";
import { useEffect, useState } from "react";
import { KeyboardAvoidingView, Platform, ScrollView, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { LoadFailed, Notice, SectionTitle, SkeletonRows } from "@/components/app/parts";
import { Button } from "@/components/ui/Button";
import { Input } from "@/components/ui/Input";
import { Text } from "@/components/ui/Text";
import { useToast } from "@/components/ui/Toast";
import { listPreRegistrations, updatePreRegistrationContact } from "@/lib/api.gen";
import { apiMessage } from "@/lib/api-message";
import { phone as formatPhone } from "@/lib/format";
import { success } from "@/lib/haptics";
import { readable } from "@/lib/layout";
import { recallPreReg, rememberPreRegs } from "@/lib/prereg-cache";
import { isAuthError, signOut } from "@/lib/session";
import { useApi } from "@/lib/use-api";

export default function PreRegEditScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const toast = useToast();
  const { data, failed, loading, reload } = useApi(async () => {
    const result = await listPreRegistrations();
    rememberPreRegs(result.rows);
    return result;
  }, id);
  const reg = data?.rows.find((r) => r.id === id) ?? recallPreReg(id);
  const [form, setForm] = useState<{ church: string; manager: string; phone: string } | null>(null);
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState<string | null>(null);

  // Filled once, so a background reload never replaces what is being typed.
  useEffect(() => {
    if (reg && !form) setForm({ church: reg.churchName, manager: reg.managerName, phone: formatPhone(reg.managerPhone) });
  }, [reg, form]);

  const save = async () => {
    if (!reg || !form || saving) return;
    setSaving(true);
    setMessage(null);
    try {
      const result = await updatePreRegistrationContact({
        id: reg.id,
        churchName: form.church,
        denomination: reg.denomination ?? "",
        managerName: form.manager,
        managerPhone: form.phone,
      });
      success();
      toast.show({ message: result.changed ? "접수 정보를 수정했습니다" : "바뀐 내용이 없습니다" });
      router.back();
    } catch (error) {
      if (isAuthError(error)) void signOut();
      else setMessage(apiMessage(error, "저장하지 못했습니다. 입력한 내용은 그대로 있으니 다시 시도해 주세요."));
    } finally {
      setSaving(false);
    }
  };

  return (
    <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === "ios" ? "padding" : "height"} className="bg-background">
      <Stack.Screen options={{ headerShown: true, title: "접수 정보 수정", headerBackTitle: "접수" }} />
      <ScrollView
        keyboardShouldPersistTaps="handled"
        contentInsetAdjustmentBehavior="automatic"
        contentContainerStyle={{ paddingBottom: insets.bottom + 32, paddingHorizontal: 20, paddingTop: 16 }}
      >
        <View style={readable} className="gap-item">
          {!form && failed ? <LoadFailed what="접수 내용" onRetry={() => void reload()} /> : null}
          {!form && loading ? <SkeletonRows count={3} /> : null}
          {form ? (
            <>
              <SectionTitle>교회명</SectionTitle>
              <Input value={form.church} onChangeText={(v) => setForm({ ...form, church: v })} autoCorrect={false} accessibilityLabel="교회명" className="min-h-[52px] bg-card" />
              <View className="pt-inset">
                <SectionTitle>담당자</SectionTitle>
                <View className="gap-item">
                  <Input value={form.manager} onChangeText={(v) => setForm({ ...form, manager: v })} autoCorrect={false} textContentType="name" accessibilityLabel="담당자 이름" placeholder="담당자 이름" className="min-h-[52px] bg-card" />
                  <Input value={form.phone} onChangeText={(v) => setForm({ ...form, phone: v })} keyboardType="phone-pad" textContentType="telephoneNumber" accessibilityLabel="담당자 연락처" placeholder="010-0000-0000" className="min-h-[52px] bg-card" />
                </View>
              </View>
              <Notice>담당자를 바꾸면 이전 담당자 정보는 보관되고, 이후 알림톡은 새 번호로 갑니다. 교단은 웹의 사전접수 관리에서 바꿉니다.</Notice>
              {message ? <Text className="text-[15px] text-destructive">{message}</Text> : null}
              <Button className="min-h-[52px]" disabled={saving} onPress={() => void save()}>
                {saving ? "저장하는 중…" : "저장"}
              </Button>
            </>
          ) : null}
        </View>
      </ScrollView>
    </KeyboardAvoidingView>
  );
}
