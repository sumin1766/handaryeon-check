import { CampBackground } from "@/components/app/CampBackground";
import { Stack, useLocalSearchParams, useRouter } from "expo-router";
import { useEffect, useMemo, useState } from "react";
import { Linking, RefreshControl, SectionList, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { Badge, Divider, Group, InfoRow, LoadFailed, Notice, SectionTitle, SkeletonRows } from "@/components/app/parts";
import { Stepper, Toggle } from "@/components/native";
import { Button } from "@/components/ui/Button";
import { Text } from "@/components/ui/Text";
import { useToast } from "@/components/ui/Toast";
import { getChurch, setChurchCheckin, setChurchPayment, type GetChurchOutput } from "@/lib/api.gen";
import { apiMessage } from "@/lib/api-message";
import { dateTime, personGroupLabel, phone, won } from "@/lib/format";
import { success } from "@/lib/haptics";
import { isAuthError, signOut, useReadySession } from "@/lib/session";
import { useThemeColors } from "@/lib/theme";
import { useApi } from "@/lib/use-api";

type Person = GetChurchOutput["people"][number];

function PersonRow({ person }: { person: Person }) {
  return (
    <View className="min-h-[52px] flex-row items-center gap-item bg-card px-inset py-stack">
      <View className="flex-1 gap-inline">
        <Text className="text-[17px] text-foreground">{person.name}</Text>
        {person.note ? <Text className="text-[13px] text-muted-foreground">{person.note}</Text> : null}
      </View>
      <Text className="text-[15px] text-muted-foreground">{personGroupLabel(person.gender, person.ageGroup)}</Text>
      {person.lodging ? <Badge tone="accent">{person.lodgingName ?? "숙소 미배정"}</Badge> : null}
    </View>
  );
}

export default function ChurchScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const insets = useSafeAreaInsets();
  const colors = useThemeColors();
  const toast = useToast();
  const router = useRouter();
  const session = useReadySession();
  const canEdit = session?.role === "admin" || session?.role === "staff";
  const { data, failed, loading, refreshing, reload, refresh, setData } = useApi(() => getChurch({ id }), id);
  const [count, setCount] = useState(0);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (data) setCount(data.actualCount ?? data.people.length);
  }, [data?.id, data?.actualCount, data?.people.length]);

  const sections = useMemo(() => {
    const people = data?.people ?? [];
    return [
      { title: `숙박 ${people.filter((p) => p.lodging).length}명`, data: people.filter((p) => p.lodging) },
      { title: `비숙박 ${people.filter((p) => !p.lodging).length}명`, data: people.filter((p) => !p.lodging) },
    ].filter((s) => s.data.length > 0);
  }, [data?.people]);

  const save = async (checkedIn: boolean) => {
    if (!data || saving) return;
    setSaving(true);
    try {
      const result = await setChurchCheckin({ id: data.id, checkedIn, actualCount: checkedIn ? count : null });
      setData((d) => ({ ...d, isCheckedIn: result.isCheckedIn, actualCount: result.actualCount, checkedInAt: result.isCheckedIn ? new Date().toISOString() : null }));
      success();
      toast.show({ message: checkedIn ? `${data.name} 체크인 완료` : `${data.name} 체크인을 해제했습니다` });
    } catch (error) {
      if (isAuthError(error)) void signOut();
      else toast.show({ message: "체크인을 저장하지 못했습니다. 다시 시도해 주세요." });
    } finally {
      setSaving(false);
    }
  };

  const paid = !!data?.payment && (data.payment.paidCash || data.payment.paidTransfer);
  // 현장접수 교회의 납부 표시는 웹 현장접수처럼 모든 역할이 바꿀 수 있다.
  const canPay = canEdit || data?.source === "onsite";
  const unassigned = (data?.people ?? []).filter((p) => p.lodging && !p.lodgingName).length;

  const [paying, setPaying] = useState(false);
  const pay = async (change: { paidTransfer?: boolean; paidCash?: boolean }) => {
    if (!data || paying || !canPay) return;
    setPaying(true);
    const before = data.payment;
    // Shown at once; the server's answer replaces it, and a failure puts the old value back.
    setData((d) => ({ ...d, payment: { amount: d.payment?.amount ?? 0, paidTransfer: d.payment?.paidTransfer ?? false, paidCash: d.payment?.paidCash ?? false, ...change } }));
    try {
      const result = await setChurchPayment({ churchId: data.id, ...change });
      setData((d) => ({ ...d, payment: result }));
    } catch (error) {
      setData((d) => ({ ...d, payment: before }));
      if (isAuthError(error)) void signOut();
      else toast.show({ message: apiMessage(error, "납부 표시를 저장하지 못했습니다. 다시 시도해 주세요.") });
    } finally {
      setPaying(false);
    }
  };

  return (
    <>
      <CampBackground />
      <Stack.Screen options={{ headerShown: true, title: data?.name ?? "교회", headerBackTitle: "명단" }} />
      <SectionList
        className="flex-1"
        sections={sections}
        keyExtractor={(p) => p.id}
        renderItem={({ item }) => <PersonRow person={item} />}
        ItemSeparatorComponent={Divider}
        stickySectionHeadersEnabled={false}
        contentInsetAdjustmentBehavior="automatic"
        contentContainerStyle={{ paddingBottom: insets.bottom + 32, paddingHorizontal: 20, paddingTop: 16 }}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={refresh} tintColor={colors.primary} />}
        renderSectionHeader={({ section }) => (
          <View className="pt-group">
            <SectionTitle>{section.title}</SectionTitle>
          </View>
        )}
        ListHeaderComponent={
          <View className="gap-item">
            {failed && !data ? <LoadFailed what="교회 정보" onRetry={() => void reload()} /> : null}
            {loading && !data ? <SkeletonRows count={4} /> : null}
            {data ? (
              <>
                <View className="flex-row flex-wrap items-center gap-stack pb-stack">
                  <Text className="text-[28px] font-bold text-foreground">{data.name}</Text>
                  {data.isCheckedIn ? <Badge tone="good">{`도착 ${data.actualCount ?? ""}`.trim()}</Badge> : <Badge>미도착</Badge>}
                  {data.source === "onsite" ? <Badge tone="accent">현장접수</Badge> : null}
                </View>
                <Group>
                  <InfoRow label="교단" value={data.denomination ?? "미입력"} />
                  <Divider />
                  <InfoRow label="담당자" value={data.contactName ?? "미등록"} />
                  {data.phone ? (
                    <>
                      <Divider />
                      <InfoRow label="연락처" value={phone(data.phone)} onPress={() => void Linking.openURL(`tel:${data.phone?.replace(/\D/g, "")}`)} />
                    </>
                  ) : null}
                  <Divider />
                  <InfoRow
                    label="회비"
                    value={data.payment ? won(data.payment.amount) : "미산정"}
                    trailing={data.payment ? <Badge tone={paid ? "good" : "warn"}>{paid ? "납부" : "미납"}</Badge> : undefined}
                  />
                </Group>
                {data.memo ? <Notice>{data.memo}</Notice> : null}

                <View className="pt-group">
                  <SectionTitle>현장 체크인</SectionTitle>
                  {canEdit ? (
                    <Group className="gap-item p-inset">
                      <Stepper label="실제 도착 인원" detail={`접수 ${data.people.length}명`} value={count} min={0} max={9999} onChange={setCount} format={(v) => `${v}명`} />
                      <Button className="min-h-[52px]" disabled={saving} onPress={() => void save(true)}>
                        {data.isCheckedIn ? "도착 인원 수정" : "체크인 완료"}
                      </Button>
                      {data.isCheckedIn ? (
                        <Button variant="ghost" disabled={saving} onPress={() => void save(false)}>
                          체크인 해제
                        </Button>
                      ) : null}
                    </Group>
                  ) : (
                    <Notice>
                      {data.isCheckedIn ? `${dateTime(data.checkedInAt)}에 ${data.actualCount ?? 0}명 도착으로 체크인되었습니다.` : "아직 체크인하지 않았습니다. QR체크인 탭에서 처리할 수 있습니다."}
                    </Notice>
                  )}
                </View>
                {canPay ? (
                  <View className="pt-group">
                    <SectionTitle>회비 납부 표시</SectionTitle>
                    <Group className="px-inset py-stack">
                      <Toggle disabled={paying} label="계좌이체로 받음" value={data.payment?.paidTransfer ?? false} onChange={(v) => void pay({ paidTransfer: v })} />
                      <Toggle disabled={paying} label="현금으로 받음" value={data.payment?.paidCash ?? false} onChange={(v) => void pay({ paidCash: v })} />
                    </Group>
                  </View>
                ) : null}
                {unassigned > 0 ? (
                  <Button variant="tinted" className="mt-item" onPress={() => router.push("/lodgings")}>
                    {`숙소 배정하기 (미배정 ${unassigned}명)`}
                  </Button>
                ) : null}
                {canEdit ? (
                  <Button variant="tinted" className="mt-item" onPress={() => router.push({ pathname: "/roster-edit/[id]", params: { id: data.id } })}>
                    명단 수정
                  </Button>
                ) : null}
                {data.people.length === 0 ? <Notice>등록된 참석자가 없습니다.</Notice> : null}
              </>
            ) : null}
          </View>
        }
      />
    </>
  );
}
