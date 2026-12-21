import { CampBackground } from "@/components/app/CampBackground";
import { Stack, useLocalSearchParams, useRouter } from "expo-router";
import { useEffect, useState } from "react";
import { Pressable, ScrollView, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { Divider, Group, Icon, InfoRow, LoadFailed, Notice, SectionTitle, SkeletonRows } from "@/components/app/parts";
import { Button } from "@/components/ui/Button";
import { Text } from "@/components/ui/Text";
import { useToast } from "@/components/ui/Toast";
import { confirmPreRegistration, getConfirmCandidates, listPreRegistrations } from "@/lib/api.gen";
import { apiMessage } from "@/lib/api-message";
import { won } from "@/lib/format";
import { success } from "@/lib/haptics";
import { readable } from "@/lib/layout";
import { isAuthError, signOut } from "@/lib/session";
import { useThemeColors } from "@/lib/theme";
import { useApi } from "@/lib/use-api";

const NEW = "new";

/** 확정·재확정: 웹 사전접수 관리의 확정과 같은 처리. 누르기 전에 무엇이 일어나는지 먼저 보여 준다. */
export default function PreRegConfirmScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const colors = useThemeColors();
  const toast = useToast();
  const { data, failed, loading, reload } = useApi(async () => {
    const [list, found] = await Promise.all([listPreRegistrations(), getConfirmCandidates({ id })]);
    return { reg: list.rows.find((r) => r.id === id) ?? null, review:found.review,candidates: found.candidates };
  }, id);
  const [picked, setPicked] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState<string | null>(null);

  const review = data?.review;
  const reg = data?.reg ?? null;
  const candidates = data?.candidates ?? [];
  const comparison = candidates.find(c => c.id === picked) ?? candidates[0];
  useEffect(() => {
    if (data && (data.reg?.linked || !data.candidates.length)) setPicked(NEW);
    else if (data && picked !== NEW && !data.candidates.some(c => c.id === picked)) setPicked(null);
  }, [data, picked]);

  const first = !!reg && !reg.linked && reg.status !== "applied" && !reg.appliedAt;
  const tail = reg ? reg.managerPhone.replace(/\D/g, "").slice(-4) : "";

  const confirm = async () => {
    if (!reg || (reg.linked && (!review || failed)) || saving || picked === null) return;
    setSaving(true);
    setMessage(null);
    try {
      const link = !reg.linked && picked !== NEW;
      const result = await confirmPreRegistration({ id: reg.id, ...(review ? {revision:review.revision}:{}), mode: link ? "link" : "new", ...(link ? { churchId: picked } : {}) });
      success();
      toast.show({
        message:
          result.notification === "failed" || result.notification === "unsent"
            ? `확정 완료 (${result.peopleCount}명 · ${won(result.amount)}). 알림톡은 보내지 못했습니다`
            : `확정 완료 — ${result.peopleCount}명 등록 · 회비 ${won(result.amount)}`,
      });
      router.back();
    } catch (error) {
      if (isAuthError(error)) void signOut();
      else setMessage(apiMessage(error, "확정하지 못했습니다. 잠시 후 다시 시도해 주세요."));
    } finally {
      setSaving(false);
    }
  };

  const choice = (value: string, title: string, detail: string) => (
    <Pressable
      accessibilityRole="radio"
      accessibilityState={{ selected: picked === value }}
      onPress={() => setPicked(value)}
      className="min-h-[56px] flex-row items-center gap-item px-inset py-stack active:bg-secondary"
    >
      <View className="flex-1 gap-inline">
        <Text className="text-[17px] text-foreground">{title}</Text>
        <Text className="text-[13px] text-muted-foreground">{detail}</Text>
      </View>
      {picked === value ? <Icon sf="checkmark" md="check" color={colors.primary} /> : null}
    </Pressable>
  );

  return (
    <>
      <CampBackground />
      <Stack.Screen options={{ headerShown: true, title: reg?.linked ? "재확정" : "확정", headerBackTitle: "접수" }} />
      <ScrollView
        className="flex-1"
        contentInsetAdjustmentBehavior="automatic"
        contentContainerStyle={{ paddingBottom: insets.bottom + 32, paddingHorizontal: 20, paddingTop: 16 }}
      >
        <View style={readable} className="gap-item">
          {failed && !data ? <LoadFailed what="확정 정보" onRetry={() => void reload()} /> : null}
          {loading && !data ? <SkeletonRows count={4} /> : null}
          {data && !reg ? <Notice>이 접수를 찾을 수 없습니다. 삭제되었거나 다른 시즌의 접수일 수 있습니다.</Notice> : null}
          {reg ? (
            <>
              <Text className="text-[28px] font-bold text-foreground">{reg.churchName}</Text>
              {reg.linked ? review ? <>
                <Text className="text-muted-foreground">{reg.managerName} · 이 접수 기준</Text>
                <Group>{review.fees.map((f,i)=><View key={f.title}>
                  {i>0?<Divider/>:null}
                  {i===4?<View className="flex-row justify-between p-inset bg-secondary"><Text className="font-bold text-primary">{f.title}</Text><Text className="font-bold text-primary">{f.value}</Text></View>:<InfoRow label={f.title} value={f.value}/>}
                </View>)}</Group>
                <Text className="text-[13px] text-muted-foreground">직접 받은 회비는 별도로 확인하세요. 재확정 시 자동 청구·환불되지 않습니다.</Text>
                <View className="rounded-card bg-card p-inset gap-2">
                  <View className="flex-row gap-2">{["기존 명단 "+review.oldCount+"명","최종 명단 "+review.newCount+"명"].map(t=><Text key={t} className="flex-1 font-bold text-foreground">{t}</Text>)}</View>
                  {review.rows.map((row,i)=><View key={i}><Divider/>
                    <View className="flex-row gap-2 py-2">{[row.before,row.after].map((v,j)=><View key={j} className="flex-1">
                      <Text className={row.tag?"font-bold text-primary":"text-foreground"}>{v.split(" · ")[0]||"—"}{row.tag && j===(row.after?1:0)?"  "+row.tag:""}</Text>
                      {v.includes(" · ")?<Text className="text-[12px] text-muted-foreground">{v.split(" · ").slice(1).join(" · ")}</Text>:null}
                    </View>)}</View>
                  </View>)}
                </View>
              </> : <LoadFailed what="재확정 비교" onRetry={()=>void reload()}/> : <Group>
                <InfoRow label="인원" value={`${reg.headCount}명`} />
                <Divider />
                <InfoRow label="예상 회비" value={won(reg.expectedFee)} />
                <Divider />
                <InfoRow label="담당자" value={reg.managerName} />
              </Group>}

              {reg.linked ? (
                <Notice>이미 운영 명단에 연결된 접수입니다. 재확정하면 신청자가 고친 명단이 운영 명단에 반영되고, 알림톡은 다시 보내지 않습니다.</Notice>
              ) : (
                <View className="pt-inset">
                  <SectionTitle>운영 명단의 어느 교회로 넣을까요</SectionTitle>
                  <Group>
                    {candidates.map((c) => (
                      <View key={c.id}>
                        {choice(c.id, `${c.name}에 합치기`, `${c.exact ? "이름 일치" : "이름 비슷함"} · ${c.address.verdict} · 현재 ${c.peopleCount}명${c.denomination ? ` · ${c.denomination}` : ""}`)}
                        <Divider />
                      </View>
                    ))}
                    {choice(NEW, "새 교회로 등록", candidates.length ? "위 교회와 다른 교회일 때" : "같은 이름의 교회가 아직 없습니다")}
                  </Group>
                  {comparison && picked !== NEW ? (
                    <View className="mt-3 gap-2 rounded-card bg-card p-inset">
                      <Text className="font-semibold text-foreground">{comparison.address.verdict} · 이름 겹침 {comparison.names.count}명</Text>
                      <View className="flex-row gap-3">
                        {(["incoming","existing"] as const).map(side => (
                          <View key={side} className="flex-1 gap-1">
                            <Text className="font-semibold text-foreground">{side === "incoming" ? "신청" : "기존"} · {comparison.names[side].length}명</Text>
                            <Text className="text-foreground">{side === "incoming" ? reg.churchName : comparison.name}</Text>
                            <Text className="text-[13px] text-muted-foreground">{comparison.address[side]}</Text>
                            <View className="flex-row flex-wrap gap-1">
                              {comparison.names[side].map((m,i) => <Text key={i} className={m.overlap ? "rounded bg-orange-100 px-1 font-bold text-orange-900" : "px-1 text-foreground"}>{m.name}</Text>)}
                            </View>
                          </View>
                        ))}
                      </View>
                      <Text className="text-[13px] text-muted-foreground">강조한 이름은 동명이인일 수 있습니다. 합쳐도 중복은 자동 삭제되지 않습니다.</Text>
                      {!picked ? <Text className="text-primary">합칠 교회 또는 새 교회 등록을 선택하세요.</Text> : null}
                    </View>
                  ) : null}
                </View>
              )}

              {first ? <Notice>{`확정하면 담당자(수신번호 뒤 4자리: ${tail})에게 알림톡이 자동 발송됩니다.`}</Notice> : null}
              {!first && !reg.linked ? <Notice>이 접수는 알림톡을 자동으로 보내지 않습니다.</Notice> : null}
              {message ? <Text className="text-[15px] text-destructive">{message}</Text> : null}
              <Button className="min-h-[52px]" disabled={saving || picked === null || (reg.linked && (!review || failed))} onPress={() => void confirm()}>
                {saving ? "처리하는 중…" : reg.linked ? "재확정" : "확정"}
              </Button>
            </>
          ) : null}
        </View>
      </ScrollView>
    </>
  );
}
