import { CampBackground } from "@/components/app/CampBackground";
import { useRouter } from "expo-router";
import { type ReactElement, useMemo, useState } from "react";
import { KeyboardAvoidingView, Platform, ScrollView, View } from "react-native";

import { Button } from "@/components/ui/Button";
import { Input } from "@/components/ui/Input";
import { Text } from "@/components/ui/Text";
import { useToast } from "@/components/ui/Toast";
import { QuickOnsite, type Registration } from "./QuickOnsite";
import { SegmentedControl } from "@/components/native";
import { apiMessage } from "@/lib/api-message";
import { createOnsiteChurch } from "@/lib/api.gen";
import { success } from "@/lib/haptics";
import { readable } from "@/lib/layout";
import { ONSITE_GROUPS, parseNames } from "@/lib/onsite";
import { isAuthError, signOut, useReadySession } from "@/lib/session";
import { useTabInsets } from "@/lib/use-tab-insets";

import { Notice, SectionTitle } from "./parts";

const emptyNames = () => Object.fromEntries(ONSITE_GROUPS.map((g) => [g.key, ""])) as Record<string, string>;

/** 현장접수: 교회 한 곳과 그 참석자 이름을 구분별로 적어 한 번에 등록한다 (웹 현장접수와 같은 저장). */
export function OnsiteForm({ header }: { header: ReactElement }) {
  const session = useReadySession();
  const [form, setForm] = useState<"church" | "quick">("church");
  const insets = useTabInsets();
  const toast = useToast();
  const router = useRouter();
  const [church, setChurch] = useState("");
  const [contact, setContact] = useState("");
  const [phone, setPhone] = useState("");
  const [names, setNames] = useState(emptyNames);
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const [done, setDone] = useState<Registration | null>(null);

  const parsed = useMemo(
    () => ONSITE_GROUPS.map((g) => ({ group: g, people: parseNames(names[g.key] ?? "") })),
    [names],
  );
  const total = parsed.reduce((sum, p) => sum + p.people.length, 0);
  const lodging = parsed.filter((p) => p.group.lodging).reduce((sum, p) => sum + p.people.length, 0);

  const submit = async () => {
    if (saving) return;
    if (!church.trim()) return setMessage("교회명을 입력해 주세요.");
    if (!session?.season) return setMessage("활성 시즌이 없습니다.");
    if (!total || total > 500) return setMessage("참석자는 1명에서 500명까지 등록할 수 있습니다.");
    if (parsed.some(({ people }) => people.some((p) => p.name.length > 60 || (p.note?.length ?? 0) > 200))) {
      return setMessage("이름은 60자, 비고는 200자 이내로 입력해 주세요.");
    }
    setSaving(true);
    setMessage(null);
    try {
      const result = await createOnsiteChurch({
        churchName: church.trim(),
        seasonId: session.season.id,
        ...(contact.trim() ? { contactName: contact.trim() } : {}),
        ...(phone.trim() ? { phone: phone.trim() } : {}),
        people: parsed.flatMap(({ group, people }) =>
          people.map((p) => ({
            name: p.name,
            note: p.note ?? null,
            gender: group.gender,
            ageGroup: group.ageGroup,
            lodging: group.lodging,
          })),
        ),
      });
      success();
      setDone({ id: result.churchId, church: church.trim(), count: result.count, lodging });
      toast.show({ message: `${church.trim()} ${result.count}명 현장접수 완료` });
      setChurch("");
      setContact("");
      setPhone("");
      setNames(emptyNames());
    } catch (error) {
      if (isAuthError(error)) void signOut();
      else setMessage(apiMessage(error, "등록 결과를 확인하지 못했습니다. 재등록 전 현장접수 목록을 확인해 주세요."));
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
    <KeyboardAvoidingView
      style={{ flex: 1 }}
      behavior={Platform.OS === "ios" ? "padding" : "height"}
      className="bg-background"
    >
      <CampBackground />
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
                <Button
                  variant="tinted"
                  onPress={() => router.push({ pathname: "/lodgings", params: { churchId: done.id } })}
                >
                  {`숙박 ${done.lodging}명 숙소 배정하기`}
                </Button>
              ) : null}
            </View>
          ) : null}
          <Button variant="ghost" onPress={() => router.push("/onsite-list")}>
            현장접수 목록·납부 표시 보기
          </Button>

          <SegmentedControl<"church" | "quick">
            options={[
              { label: "교회 단위", value: "church" },
              { label: "세계로 빠른 등록", value: "quick" },
            ]}
            value={form}
            onChange={(next) => {
              if (!saving) setForm(next);
            }}
          />
          {form === "quick" ? (
            <QuickOnsite onDone={setDone} />
          ) : (
            <View className="gap-item" pointerEvents={saving ? "none" : "auto"}>
              <SectionTitle>교회</SectionTitle>
              <Input
                maxLength={100}
                value={church}
                onChangeText={setChurch}
                placeholder="교회명 (필수)"
                autoCorrect={false}
                accessibilityLabel="교회명"
                className="min-h-[52px] bg-card"
              />
              <Input
                maxLength={60}
                value={contact}
                onChangeText={setContact}
                placeholder="담당자 이름"
                autoCorrect={false}
                textContentType="name"
                accessibilityLabel="담당자 이름"
                className="bg-card"
              />
              <Input
                maxLength={30}
                value={phone}
                onChangeText={setPhone}
                placeholder="담당자 연락처"
                keyboardType="phone-pad"
                textContentType="telephoneNumber"
                accessibilityLabel="담당자 연락처"
                className="bg-card"
              />

              <View className="pt-inset">
                <SectionTitle>{`숙박 ${lodging}명`}</SectionTitle>
                <View className="gap-item">{groupFields(true)}</View>
              </View>
              <View className="pt-inset">
                <SectionTitle>{`비숙박 ${total - lodging}명`}</SectionTitle>
                <View className="gap-item">{groupFields(false)}</View>
              </View>

              <Text className="pt-stack text-[13px] text-muted-foreground">
                이름 뒤에 괄호를 붙이면 비고로 저장됩니다. 예: 홍길동(인솔)
              </Text>
              {message ? <Text className="text-[15px] text-destructive">{message}</Text> : null}
              <Button
                className="min-h-[52px]"
                disabled={saving || !total || !session?.season}
                onPress={() => void submit()}
              >
                {saving ? "등록하는 중…" : `${total}명 현장접수 등록`}
              </Button>
            </View>
          )}
        </View>
      </ScrollView>
    </KeyboardAvoidingView>
  );
}
