import { Stack, useLocalSearchParams, useRouter } from "expo-router";
import { useState, useRef } from "react";
import { Alert, ScrollView, View, Pressable } from "react-native";
import { CampBackground } from "@/components/app/CampBackground";
import { LoadFailed, SkeletonRows } from "@/components/app/parts";
import { Button } from "@/components/ui/Button";
import { Input } from "@/components/ui/Input";
import { Text } from "@/components/ui/Text";
import { getOrderTools, setOrderContact, setOrderLink } from "@/lib/api.gen";
import { apiMessage } from "@/lib/api-message";
import { matches } from "@/lib/format";
import { kst } from "@/lib/order-table";
import { useApi } from "@/lib/use-api";
import { isAuthError, signOut, useReadySession } from "@/lib/session";

export default function OrderTools() {
  const { seasonId, orderNo } = useLocalSearchParams<{ seasonId: string; orderNo: string }>();
  const router = useRouter();
  const admin = useReadySession()?.role === "admin";
  const key = { seasonId, orderNo };
  const { data, failed, reload } = useApi(() => getOrderTools(key), seasonId + ":" + orderNo);
  const [search, query] = useState(""),
    [limit, show] = useState(10);
  const [draft, edit] = useState<{ phone: string; name: string } | null>(null);
  const [choosing, choose] = useState(false);
  const [busy, setBusy] = useState(false);
  const lock = useRef(false);
  const linked = data?.registrations.find((r) => r.id === data.linked);
  const list =
    data?.registrations.filter((r) => matches(search, r.church, r.manager, r.phone)) ?? [];
  function save(title: string, body: string, action: () => Promise<unknown>) {
    if (lock.current) return;
    Alert.alert(title, body, [
      { text: "취소", style: "cancel" },
      {
        text: "확인",
        onPress: async () => {
          if (lock.current) return;
          lock.current = true;
          setBusy(true);
          try {
            await action();
            router.back();
          } catch (e) {
            if (isAuthError(e)) void signOut();
            else
              Alert.alert("저장 실패", apiMessage(e, "목록을 새로고침한 후 다시 시도해 주세요."));
          } finally {
            setBusy(false);
            lock.current = false;
          }
        },
      },
    ]);
  }
  return (
    <>
      <CampBackground />
      <Stack.Screen options={{ headerShown: true, title: "신청 관리", headerBackTitle: "신청" }} />
      <ScrollView
        contentInsetAdjustmentBehavior="automatic"
        keyboardShouldPersistTaps="handled"
        automaticallyAdjustKeyboardInsets
        contentContainerStyle={{ padding: 18, paddingBottom: 64, gap: 14 }}
      >
        {failed ? (
          <LoadFailed what="신청 정보" onRetry={() => void reload()} />
        ) : !data ? (
          <SkeletonRows />
        ) : (
          <>
            <View className="gap-1">
              <Text className="text-2xl font-bold">{data.church}</Text>
              <Text className="text-muted-foreground">{data.original}</Text>
              <Text className="text-sm text-muted-foreground">주문번호 {orderNo}</Text>
            </View>
            {data.failures.map((f) => (
              <View key={f.kind} className="rounded-2xl bg-red-50 p-4 gap-1">
                <Text className="font-bold text-red-800">{f.kind} 안내 발송 실패</Text>
                <Text selectable className="text-red-900">
                  {f.reason}
                </Text>
                <Text className="text-sm text-red-700">{kst(f.time)}</Text>
              </View>
            ))}
            <View className="rounded-2xl bg-card p-4 gap-3">
              <Text className="text-lg font-bold">사전접수 연결</Text>
              <Text>
                {linked
                  ? `${linked.church} · ${linked.count}명\n${linked.manager} · ${linked.phone}`
                  : "연결된 사전접수가 없습니다."}
              </Text>
              <Button variant="tinted" onPress={() => choose(!choosing)}>
                {choosing ? "목록 닫기" : linked ? "연결 변경" : "사전접수 찾기"}
              </Button>
              {linked && !choosing ? (
                <Button
                  disabled={busy}
                  variant="ghost"
                  onPress={() =>
                    save(
                      "연결 해제",
                      linked.church +
                        " 사전접수와의 연결을 해제합니다. 자동 연결도 중지되며 명단은 삭제되지 않습니다.",
                      () => setOrderLink({ ...key, registrationId: null }),
                    )
                  }
                >
                  연결 해제
                </Button>
              ) : null}
              {choosing ? (
                <>
                  <Input
                    placeholder="교회명 또는 담당자 검색"
                    value={search}
                    onChangeText={(v) => {
                      query(v);
                      show(10);
                    }}
                  />
                  {list.length === 0 ? <Text>일치하는 사전접수가 없습니다.</Text> : null}
                  {list.slice(0, limit).map((r) => (
                    <Pressable
                      key={r.id}
                      accessibilityRole="button"
                      disabled={busy || r.id === data.linked}
                      className="border-t border-primary/15 py-3 gap-1"
                      onPress={() =>
                        save(
                          linked ? "연결 변경" : "사전접수 연결",
                          data.church +
                            " 신청을 다음 접수에 연결합니다.\n" +
                            r.church +
                            " · " +
                            r.count +
                            "명\n" +
                            r.manager +
                            " · " +
                            r.phone,
                          () => setOrderLink({ ...key, registrationId: r.id }),
                        )
                      }
                    >
                      <Text className="font-bold text-primary">
                        {r.church} · {r.count}명{r.id === data.linked ? "  (현재 연결)" : ""}
                      </Text>
                      <Text>
                        {r.manager} · {r.phone}
                      </Text>
                      {r.reason ? (
                        <Text className="text-sm text-muted-foreground">{r.reason}</Text>
                      ) : null}
                    </Pressable>
                  ))}
                  {list.length > limit ? (
                    <Button variant="ghost" onPress={() => show(limit + 20)}>
                      더 보기
                    </Button>
                  ) : null}
                </>
              ) : null}
            </View>
            {admin ? (
              <View className="rounded-2xl bg-card p-4 gap-3">
                <Text className="text-lg font-bold">발송용 연락처</Text>
                <Text className="text-muted-foreground">
                  명단·회비 안내에만 사용합니다. 신청 원본은 그대로 유지되며 저장 시 발송되지
                  않습니다.
                </Text>
                {draft ? (
                  <>
                    <Input
                      placeholder="담당자 이름 (선택)"
                      accessibilityLabel="발송용 담당자"
                      value={draft.name}
                      maxLength={40}
                      onChangeText={(name) => edit({ ...draft, name })}
                    />
                    <Input
                      placeholder="010-0000-0000"
                      accessibilityLabel="발송용 휴대전화"
                      keyboardType="phone-pad"
                      maxLength={20}
                      value={draft.phone}
                      onChangeText={(phone) => edit({ ...draft, phone })}
                    />
                    <Button
                      disabled={busy}
                      onPress={() =>
                        save("발송용 연락처 저장", draft.name + " " + draft.phone, () =>
                          setOrderContact({ ...key, ...draft, reset: false }),
                        )
                      }
                    >
                      연락처 저장
                    </Button>
                    <Button variant="ghost" onPress={() => edit(null)}>
                      취소
                    </Button>
                  </>
                ) : (
                  <>
                    <Text>
                      {data.contact
                        ? [data.contact.name, data.contact.phone].filter(Boolean).join(" · ")
                        : "신청자 연락처 사용 중"}
                    </Text>
                    <Button
                      variant="tinted"
                      onPress={() => edit(data.contact ?? { name: "", phone: "" })}
                    >
                      발송용 연락처 수정
                    </Button>
                    {data.contact ? (
                      <Button
                        variant="ghost"
                        disabled={busy}
                        onPress={() =>
                          save("원본으로 복원", "다음 안내부터 신청자 연락처를 사용합니다.", () =>
                            setOrderContact({ ...key, phone: "", name: "", reset: true }),
                          )
                        }
                      >
                        신청자 연락처로 복원
                      </Button>
                    ) : null}
                  </>
                )}
              </View>
            ) : null}
          </>
        )}
      </ScrollView>
    </>
  );
}
