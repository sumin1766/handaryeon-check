import { CampBackground } from "@/components/app/CampBackground";
import { useFocusEffect } from "expo-router";
import { apiMessage } from "@/lib/api-message";
import { useCallback, useRef, useState } from "react";
import { ActivityIndicator, KeyboardAvoidingView, Platform, ScrollView, View } from "react-native";

import { Badge, Divider, Group, InfoRow, Notice, ScreenTitle, SectionTitle } from "@/components/app/parts";
import { QrScanner } from "@/components/app/QrScanner";
import { Stepper } from "@/components/native";
import { Button } from "@/components/ui/Button";
import { Input } from "@/components/ui/Input";
import { Text } from "@/components/ui/Text";
import { useToast } from "@/components/ui/Toast";
import { lookupCheckin, saveCheckin, type LookupCheckinOutput } from "@/lib/api.gen";
import { phone, statusLabel, won } from "@/lib/format";
import { success, tick } from "@/lib/haptics";
import { readable } from "@/lib/layout";
import { isAuthError, signOut, useReadySession } from "@/lib/session";
import { useThemeColors } from "@/lib/theme";
import { useTabInsets } from "@/lib/use-tab-insets";

const COUNT_LABELS: { key: keyof LookupCheckinOutput["counts"]; label: string }[] = [
  { key: "ms_l", label: "남학생 숙박" },
  { key: "fs_l", label: "여학생 숙박" },
  { key: "ma_l", label: "남어른 숙박" },
  { key: "fa_l", label: "여어른 숙박" },
  { key: "ms_n", label: "남학생 비숙박" },
  { key: "fs_n", label: "여학생 비숙박" },
  { key: "ma_n", label: "남어른 비숙박" },
  { key: "fa_n", label: "여어른 비숙박" },
];

type Found = { token: string; detail: LookupCheckinOutput };

export default function CheckinScreen() {
  const [focused, setFocused] = useState(false);
  const scanning = useRef(false);
  useFocusEffect(useCallback(() => {
    setFocused(true);
    return () => setFocused(false);
  }, []));
  const insets = useTabInsets();
  const colors = useThemeColors();
  const toast = useToast();
  const session = useReadySession();
  const canUndo = session?.role === "admin" || session?.role === "staff";
  const [manual, setManual] = useState("");
  const [looking, setLooking] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const [found, setFound] = useState<Found | null>(null);
  const [count, setCount] = useState(0);
  const [saving, setSaving] = useState(false);

  const lookup = async (raw: string) => {
    const token = raw.trim();
    if (!focused || scanning.current || found) return;
    if (token.length < 4 || token.length > 300) return setMessage("접수 코드를 확인해 주세요.");
    scanning.current = true;
    tick();
    setLooking(true);
    setMessage(null);
    try {
      const detail = await lookupCheckin({ token });
      setFound({ token, detail });
      setCount(detail.actualCount ?? detail.headCount);
      setManual("");
    } catch (error) {
      if (isAuthError(error)) void signOut();
      else setMessage(apiMessage(error, "접수를 확인하지 못했습니다. 연결을 확인하고 다시 시도해 주세요."));
    } finally {
      scanning.current = false;
      setLooking(false);
    }
  };

  const save = async (checkedIn: boolean) => {
    if (!found || saving) return;
    setSaving(true);
    try {
      await saveCheckin({ token: found.token, checkedIn, actualCount: checkedIn ? count : null });
      success();
      toast.show({ message: checkedIn ? `${found.detail.churchName} ${count}명 체크인 완료` : `${found.detail.churchName} 체크인을 해제했습니다` });
      setFound(null);
    } catch (error) {
      if (isAuthError(error)) void signOut();
      else toast.show({ message: apiMessage(error, "체크인을 저장하지 못했습니다. 다시 시도해 주세요.") });
    } finally {
      setSaving(false);
    }
  };

  const d = found?.detail;

  return (
    <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === "ios" ? "padding" : "height"} className="bg-background">
      <CampBackground />
      <ScrollView
        keyboardShouldPersistTaps="handled"
        contentInsetAdjustmentBehavior="automatic"
        contentContainerStyle={{ paddingTop: insets.top, paddingBottom: insets.bottom + 32, paddingHorizontal: 20 }}
      >
        <View style={readable}>
          <ScreenTitle title="QR체크인" caption={session?.season?.name} />

          {d ? (
            <View className="gap-item">
              <View className="gap-stack pb-stack">
                <Text className="text-[28px] font-bold text-foreground">{d.churchName}</Text>
                <View className="flex-row flex-wrap gap-stack">
                  <Badge tone={d.status === "applied" ? "good" : "warn"}>{statusLabel(d.status)}</Badge>
                  <Badge tone={d.paid ? "good" : "warn"}>{d.paid ? "납부 확인" : "미납"}</Badge>
                  {d.isCheckedIn ? <Badge tone="accent">{`이미 체크인 ${d.actualCount ?? 0}명`}</Badge> : null}
                  {d.linkedRegistrationCount > 1 ? <Badge>{`접수 ${d.linkedRegistrationCount}건 합산`}</Badge> : null}
                </View>
              </View>

              <Group>
                <InfoRow label="접수 인원" value={`${d.headCount}명`} />
                <Divider />
                <InfoRow label="담당자" value={`${d.managerName} ${phone(d.managerPhone)}`.trim()} />
                <Divider />
                <InfoRow label="예상 회비" value={won(d.expectedFee)} />
                {d.denomination ? (
                  <>
                    <Divider />
                    <InfoRow label="교단" value={d.denomination} />
                  </>
                ) : null}
              </Group>

              <View className="pt-inset">
                <SectionTitle>인원 구분</SectionTitle>
                <View className="flex-row flex-wrap gap-stack">
                  {COUNT_LABELS.filter((c) => d.counts[c.key] > 0).map((c) => (
                    <View key={c.key} className="rounded-control bg-card px-item py-stack">
                      <Text className="text-[13px] text-muted-foreground">{c.label}</Text>
                      <Text className="text-[17px] font-semibold text-foreground">{`${d.counts[c.key]}명`}</Text>
                    </View>
                  ))}
                </View>
              </View>

              {d.lodgings.length ? (
                <View className="pt-inset">
                  <SectionTitle>배정 숙소</SectionTitle>
                  <View className="flex-row flex-wrap gap-stack">
                    {d.lodgings.map((name) => (
                      <Badge key={name} tone="accent">
                        {name}
                      </Badge>
                    ))}
                  </View>
                </View>
              ) : null}

              {d.confirmed ? (
                <Group className="mt-inset gap-item p-inset">
                  <Stepper label="실제 도착 인원" detail={`접수 ${d.headCount}명`} value={count} min={0} max={9999} onChange={setCount} format={(v) => `${v}명`} />
                  <Button className="min-h-[52px]" disabled={saving} onPress={() => void save(true)}>
                    {d.isCheckedIn ? "도착 인원 수정" : "체크인 완료"}
                  </Button>
                  {d.isCheckedIn && canUndo ? (
                    <Button variant="ghost" disabled={saving} onPress={() => void save(false)}>
                      체크인 해제
                    </Button>
                  ) : null}
                </Group>
              ) : (
                <Notice>아직 확정되지 않은 접수라 체크인할 수 없습니다. 사전접수 관리에서 먼저 확정해 주세요.</Notice>
              )}
              <Button variant="tinted" className="min-h-[52px]" disabled={saving} onPress={() => setFound(null)}>
                다른 QR 읽기
              </Button>
            </View>
          ) : (
            <View className="gap-inset">
              {focused && <QrScanner paused={looking} onCode={(code) => void lookup(code)} />}
              {looking ? (
                <View className="flex-row items-center justify-center gap-stack">
                  <ActivityIndicator color={colors.primary} />
                  <Text className="text-[15px] text-muted-foreground">접수를 확인하는 중…</Text>
                </View>
              ) : null}
              {message ? <Text className="text-center text-[15px] text-destructive">{message}</Text> : null}
              <View className="gap-stack pt-stack">
                <SectionTitle>코드 직접 입력</SectionTitle>
                <View className="flex-row gap-stack">
                  <Input
                    value={manual}
                    onChangeText={setManual}
                    placeholder="접수 링크 또는 코드"
                    autoCapitalize="none"
                    autoCorrect={false}
                    returnKeyType="search"
                    onSubmitEditing={() => void lookup(manual)}
                    accessibilityLabel="접수 코드"
                    className="flex-1 bg-card"
                  />
                  <Button disabled={manual.trim().length < 4 || looking} onPress={() => void lookup(manual)}>
                    조회
                  </Button>
                </View>
              </View>
            </View>
          )}
        </View>
      </ScrollView>
    </KeyboardAvoidingView>
  );
}
