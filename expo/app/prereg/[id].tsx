import { CampBackground } from "@/components/app/CampBackground";
import { Stack, useLocalSearchParams, useRouter } from "expo-router";
import { useState } from "react";
import { Linking, ScrollView, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { Badge, Divider, Group, InfoRow, LoadFailed, Notice, SectionTitle, SkeletonRows } from "@/components/app/parts";
import { Toggle } from "@/components/native";
import { Button } from "@/components/ui/Button";
import { Text } from "@/components/ui/Text";
import { useToast } from "@/components/ui/Toast";
import { listPreRegistrations, setPreRegistrationPaid } from "@/lib/api.gen";
import { apiMessage } from "@/lib/api-message";
import { categoryLabel, dateTime, phone, statusLabel, won } from "@/lib/format";
import { readable } from "@/lib/layout";
import { isAuthError, signOut, useReadySession } from "@/lib/session";
import { useApi } from "@/lib/use-api";

export default function PreRegScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const insets = useSafeAreaInsets();
  const session = useReadySession();
  const canEdit = session?.role === "admin" || session?.role === "staff";
  const router = useRouter();
  const toast = useToast();
  const { data, failed, loading, reload, setData } = useApi(listPreRegistrations, id);
  const reg = data?.rows.find((r) => r.id === id);
  const [paying, setPaying] = useState(false);
  const setPaid = async (paid: boolean) => {
    if (!reg || paying || !canEdit) return;
    setPaying(true);
    const mark = (value: boolean) => setData((d) => ({ rows: d.rows.map((r) => (r.id === reg.id ? { ...r, paid: value } : r)) }));
    mark(paid);
    try {
      await setPreRegistrationPaid({ id: reg.id, paid });
      toast.show({ message: paid ? "납부 완료로 표시했습니다" : "미납으로 되돌렸습니다" });
    } catch (error) {
      mark(!paid);
      if (isAuthError(error)) void signOut();
      else toast.show({ message: apiMessage(error, "납부 상태를 저장하지 못했습니다. 다시 시도해 주세요.") });
    } finally {
      setPaying(false);
    }
  };

  return (
    <>
      <CampBackground />
      <Stack.Screen options={{ headerShown: true, title: reg?.churchName ?? "사전접수", headerBackTitle: "접수" }} />
      <ScrollView
        className="flex-1"
        contentInsetAdjustmentBehavior="automatic"
        contentContainerStyle={{ paddingBottom: insets.bottom + 32, paddingHorizontal: 20, paddingTop: 16 }}
      >
        <View style={readable} className="gap-item">
          {!reg && failed ? <LoadFailed what="접수 내용" onRetry={() => void reload()} /> : null}
          {!reg && loading ? <SkeletonRows count={4} /> : null}
          {!reg && data ? <Notice>이 접수를 찾을 수 없습니다. 삭제되었거나 다른 시즌의 접수일 수 있습니다.</Notice> : null}
          {reg ? (
            <>
              <View className="gap-stack pb-stack">
                <Text className="text-[28px] font-bold text-foreground">{reg.churchName}</Text>
                <View className="flex-row flex-wrap gap-stack">
                  <Badge tone={reg.cancelled ? "neutral" : reg.status === "applied" ? "good" : "warn"}>{reg.cancelled ? "홈페이지 취소" : statusLabel(reg.status)}</Badge>
                  <Badge tone={reg.paid ? "good" : "warn"}>{reg.paid ? "납부 확인" : "미납"}</Badge>
                  {reg.needsAdditionalPayment ? <Badge tone="warn">추가 납부 필요</Badge> : null}
                </View>
              </View>
              <Group>
                <InfoRow label="인원" value={`${reg.headCount}명`} />
                <Divider />
                <InfoRow label="예상 회비" value={won(reg.expectedFee)} />
                <Divider />
                <InfoRow label="담당자" value={reg.managerName} />
                <Divider />
                <InfoRow label="연락처" value={phone(reg.managerPhone)} onPress={() => void Linking.openURL(`tel:${reg.managerPhone.replace(/\D/g, "")}`)} />
                {reg.denomination ? (
                  <>
                    <Divider />
                    <InfoRow label="교단" value={reg.denomination} />
                  </>
                ) : null}
                {reg.region ? (
                  <>
                    <Divider />
                    <InfoRow label="지역" value={reg.region} />
                  </>
                ) : null}
                <Divider />
                <InfoRow label="접수" value={dateTime(reg.createdAt)} />
                {reg.appliedAt ? (
                  <>
                    <Divider />
                    <InfoRow label="확정" value={dateTime(reg.appliedAt)} />
                  </>
                ) : null}
              </Group>

              {canEdit ? (
                <View className="gap-item pt-stack">
                  <Group className="px-inset py-stack">
                    <Toggle disabled={paying} label="회비 납부 확인" detail="이 접수의 납부 표시입니다 (현장 교회 납부 표시와는 별개)" value={reg.paid} onChange={(v) => void setPaid(v)} />
                  </Group>
                  {reg.cancelled ? (
                    <Notice>홈페이지에서 취소된 접수입니다. 복원은 웹의 사전접수 관리에서 한 뒤 확정할 수 있습니다.</Notice>
                  ) : (
                    <Button className="min-h-[52px]" onPress={() => router.push({ pathname: "/prereg-confirm/[id]", params: { id: reg.id } })}>
                      {reg.linked ? (reg.status === "needs_review" ? "변경 내용 재확정" : "재확정") : "확정하기"}
                    </Button>
                  )}
                  <Button variant="tinted" onPress={() => router.push({ pathname: "/prereg-edit/[id]", params: { id: reg.id } })}>
                    담당자·교회명 수정
                  </Button>
                </View>
              ) : null}

              <View className="pt-inset">
                <SectionTitle>{`참석자 ${reg.members.length}명`}</SectionTitle>
                <Group>
                  {reg.members.map((m, i) => (
                    <View key={m.id}>
                      {i > 0 ? <Divider /> : null}
                      <View className="min-h-[52px] flex-row items-center gap-item px-inset py-stack">
                        <Text className="flex-1 text-[17px] text-foreground">{m.name}</Text>
                        <Text className="text-[15px] text-muted-foreground">{categoryLabel(m.category)}</Text>
                        <Badge tone={m.lodgingType === "church" ? "accent" : "neutral"}>{m.lodgingType === "church" ? "숙박" : "비숙박"}</Badge>
                      </View>
                    </View>
                  ))}
                </Group>
              </View>
            </>
          ) : null}
        </View>
      </ScrollView>
    </>
  );
}
