import { Stack, useLocalSearchParams } from "expo-router";
import * as WebBrowser from "expo-web-browser";
import { Linking, ScrollView, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { Badge, Divider, Group, InfoRow, LoadFailed, Notice, SectionTitle, SkeletonRows } from "@/components/app/parts";
import { Button } from "@/components/ui/Button";
import { Text } from "@/components/ui/Text";
import { listPreRegistrations } from "@/lib/api.gen";
import { categoryLabel, dateTime, phone, statusLabel, won } from "@/lib/format";
import { readable } from "@/lib/layout";
import { recallPreReg, rememberPreRegs } from "@/lib/prereg-cache";
import { useReadySession } from "@/lib/session";
import { useApi } from "@/lib/use-api";

export default function PreRegScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const insets = useSafeAreaInsets();
  const session = useReadySession();
  const canEdit = session?.role === "admin" || session?.role === "staff";
  const { data, failed, loading, reload } = useApi(async () => {
    const result = await listPreRegistrations();
    rememberPreRegs(result.rows);
    return result;
  }, id);
  const reg = data?.rows.find((r) => r.id === id) ?? recallPreReg(id);
  const webAdmin = session?.webUrl ? `${session.webUrl.replace(/\/$/, "")}/pre-registration-admin` : null;

  return (
    <>
      <Stack.Screen options={{ headerShown: true, title: reg?.churchName ?? "사전접수", headerBackTitle: "접수" }} />
      <ScrollView
        className="flex-1 bg-background"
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

              {canEdit && webAdmin ? (
                <Button variant="tinted" className="min-h-[52px]" onPress={() => void WebBrowser.openBrowserAsync(webAdmin)}>
                  웹에서 확정·수정하기
                </Button>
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
