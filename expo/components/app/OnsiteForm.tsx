import { useRouter } from "expo-router";
import { type ReactElement, useMemo, useState } from "react";
import { KeyboardAvoidingView, Platform, ScrollView, View } from "react-native";

import { Button } from "@/components/ui/Button";
import { Input } from "@/components/ui/Input";
import { Text } from "@/components/ui/Text";
import { useToast } from "@/components/ui/Toast";
import { ApiError, createOnsiteChurch } from "@/lib/api.gen";
import { success } from "@/lib/haptics";
import { readable } from "@/lib/layout";
import { ONSITE_GROUPS, parseNames } from "@/lib/onsite";
import { isAuthError, signOut } from "@/lib/session";
import { useTabInsets } from "@/lib/use-tab-insets";

import { Notice, SectionTitle } from "./parts";

const emptyNames = () => Object.fromEntries(ONSITE_GROUPS.map((g) => [g.key, ""])) as Record<string, string>;

/** 현장접수: 교회 한 곳과 그 참석자 이름을 구분별로 적어 한 번에 등록한다 (웹 현장접수와 같은 저장). */
export function OnsiteForm({ header }: { header: ReactElement }) {
  const insets = useTabInsets();
  const toast = useToast();
  const router = useRouter();
  const [church, setChurch] = useState("");
  const [contact, setContact] = useState("");
  const [phone, setPhone] = useState("");
  const [names, setNames] = useState(emptyNames);
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const [done, setDone] = useState<{ church: string; count: number; lodging: number } | null>(null);

  const parsed = useMemo(() => ONSITE_GROUPS.map((g) => ({ group: g, people: parseNames(names[g.key] ?? "") })), [names]);
  const total = parsed.reduce((sum, p) => sum + p.people.length, 0);
  const lodging = parsed.filter((p) => p.group.lodging).reduce((sum, p) => sum + p.people.length, 0);

  const submit = async () => {
    if (saving) return;
    if (!church.trim()) return setMessage("교회명을 입력해 주세요.");
    setSaving(true);
    setMessage(null);
    try {
      const result = await createOnsiteChurch({
        churchName: church.trim(),
        ...(contact.trim() ? { contactName: contact.trim() } : {}),
        ...(phone.trim() ? { phone: phone.trim() } : {}),
        people: parsed.flatMap(({ group, people }) =>
          people.map((p) => ({ name: p.name, note: p.note ?? null, gender: group.gender, ageGroup: group.ageGroup, lodging: group.lodging })),
        ),
      });
      success();
      setDone({ church: church.trim(), count: result.count, lodging });
      toast.show({ message: `${church.trim()} ${result.count}명 현장접수 완료` });
      setChurch("");
      setContact("");
      setPhone("");
      setNames(emptyNames());
    } catch (error) {
      if (isAuthError(error)) void signOut();
      else setMessage(error instanceof ApiError && error.status === 409 ? error.message : "등록하지 못했습니다. 입력한 내용은 그대로 있으니 다시 시도해 주세요.");
    } finally {
      setSaving(false);
    }
  };

  const groupFields = (isLodging: boolean) =>
    parsed
      .filter((p) => p.group.lodging === isLodging)
      .map(({ group, people }) => (
        <View key={group.key} className="gap-inline">
          <Text className="text-[15px] text-foreground">{`${group.label} ${people.length}명`}</Text>
          <Input
            value={names[group.key] ?? ""}
            onChangeText={(v) => setNames((n) => ({ ...n, [group.key]: v }))}
            placeholder="이름을 띄어쓰기나 쉼표로 구분"
            multiline
            autoCorrect={false}
            accessibilityLabel={`${group.label} ${isLodging ? "숙박" : "비숙박"} 이름`}
            className="min-h-[52px] bg-card"
          />
        </View>
      ));

  return (
    <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === "ios" ? "padding" : "height"} className="bg-background">
      <ScrollView
        keyboardShouldPersistTaps="handled"
        contentInsetAdjustmentBehavior="automatic"
        contentContainerStyle={{ paddingTop: insets.top, paddingBottom: insets.bottom + 32, paddingHorizontal: 20 }}
      >
        <View style={readable} className="gap-item">
          {header}
          {done ? (
            <View className="gap-item">
              <Notice>{`방금 ${done.church} ${done.count}명을 등록했고 도착 처리까지 끝났습니다.`}</Notice>
              {done.lodging > 0 ? (
                <Button variant="tinted" onPress={() => router.push("/lodgings")}>
                  {`숙박 ${done.lodging}명 숙소 배정하기`}
                </Button>
              ) : null}
            </View>
          ) : null}
          <Button variant="ghost" onPress={() => router.push("/onsite-list")}>
            현장접수 목록·납부 표시 보기
          </Button>

          <SectionTitle>교회</SectionTitle>
          <Input value={church} onChangeText={setChurch} placeholder="교회명 (필수)" autoCorrect={false} accessibilityLabel="교회명" className="min-h-[52px] bg-card" />
          <Input value={contact} onChangeText={setContact} placeholder="담당자 이름" autoCorrect={false} textContentType="name" accessibilityLabel="담당자 이름" className="bg-card" />
          <Input value={phone} onChangeText={setPhone} placeholder="담당자 연락처" keyboardType="phone-pad" textContentType="telephoneNumber" accessibilityLabel="담당자 연락처" className="bg-card" />

          <View className="pt-inset">
            <SectionTitle>{`숙박 ${lodging}명`}</SectionTitle>
            <View className="gap-item">{groupFields(true)}</View>
          </View>
          <View className="pt-inset">
            <SectionTitle>{`비숙박 ${total - lodging}명`}</SectionTitle>
            <View className="gap-item">{groupFields(false)}</View>
          </View>

          <Text className="pt-stack text-[13px] text-muted-foreground">이름 뒤에 괄호를 붙이면 비고로 저장됩니다. 예: 홍길동(인솔)</Text>
          {message ? <Text className="text-[15px] text-destructive">{message}</Text> : null}
          <Button className="min-h-[52px]" disabled={saving} onPress={() => void submit()}>
            {saving ? "등록하는 중…" : `${total}명 현장접수 등록`}
          </Button>
        </View>
      </ScrollView>
    </KeyboardAvoidingView>
  );
}
