import { CampBackground } from "@/components/app/CampBackground";
import { useFocusEffect, useRouter } from "expo-router";
import * as WebBrowser from "expo-web-browser";
import { useCallback, useEffect, useState } from "react";
import { ScrollView, View } from "react-native";

import { Divider, Group, InfoRow, NavRow, Notice, ScreenTitle, SectionTitle } from "@/components/app/parts";
import { SegmentedControl, Toggle } from "@/components/native";
import { Button } from "@/components/ui/Button";
import { Text } from "@/components/ui/Text";
import { useToast } from "@/components/ui/Toast";
import { type Appearance, applyAppearance, readAppearance } from "@/lib/appearance";
import { readable } from "@/lib/layout";
import { changeIntakeDefault, refreshSession, ROLE_LABELS, signOut, useReadySession } from "@/lib/session";
import { useTabInsets } from "@/lib/use-tab-insets";

// 앱 안에서 바로 쓰는 관리 화면.
const APP_MENUS: { title: string; detail: string; path: "/orders" | "/onsite-list" | "/lodgings" | "/places" | "/bath" }[] = [
  { title: "홈페이지 신청", detail: "신청·납부 현황 조회", path: "/orders" },
  { title: "현장접수 목록", detail: "현장 등록 교회와 납부 표시", path: "/onsite-list" },
  { title: "숙소배치", detail: "미배정 인원을 방에 넣기", path: "/lodgings" },
  { title: "장소배치", detail: "장소별 용도와 메모", path: "/places" },
  { title: "목욕쿠폰", detail: "판매 기록과 납부 표시", path: "/bath" },
];

// 인쇄·대량 내보내기·발송·설정처럼 큰 화면이 맞는 일은 같은 데이터의 웹 관리 화면을 앱 안에서 연다.
const WEB_MENUS: { title: string; path: string; adminOnly?: boolean }[] = [
  { title: "홈페이지 동기화·안내 발송", path: "/homepage-orders" },
  { title: "교회 명단 관리", path: "/registry" },
  { title: "사전접수 관리", path: "/pre-registration-admin" },
  { title: "사전접수 입력", path: "/pre-registration" },
  { title: "이름표 출력", path: "/nametags" },
  { title: "영수증", path: "/receipt" },
  { title: "사전접수 폼", path: "/apply-form" },
  { title: "설정", path: "/settings", adminOnly: true },
];

export default function MoreScreen() {
  const insets = useTabInsets();
  const toast = useToast();
  const router = useRouter();
  const session = useReadySession();
  const [switching, setSwitching] = useState(false);
  const [appearance, setAppearance] = useState<Appearance>("light");

  useEffect(() => {
    void readAppearance().then(setAppearance);
  }, []);
  useFocusEffect(
    useCallback(() => {
      void refreshSession();
    }, []),
  );

  if (!session) return null;
  const staff = session.role !== "user";
  const menus = WEB_MENUS.filter((m) => !m.adminOnly || session.role === "admin");
  const base = session.webUrl?.replace(/\/$/, "") ?? null;

  return (
    <>
      <CampBackground />
      <ScrollView
        className="flex-1"
        contentInsetAdjustmentBehavior="automatic"
        contentContainerStyle={{ paddingTop: insets.top, paddingBottom: insets.bottom + 32, paddingHorizontal: 20 }}
      >
        <View style={readable}>
          <ScreenTitle title="더보기" />

          <Group className="mb-group">
            <InfoRow label="시즌" value={session.season?.name ?? "활성 시즌 없음"} />
            <Divider />
            <InfoRow label="내 권한" value={ROLE_LABELS[session.role]} />
          </Group>

          {session.role === "admin" ? (
            <View className="mb-group">
              <SectionTitle>행사 운영</SectionTitle>
              <Group className="px-inset py-stack">
                <Toggle
                  label="행사 기간 모드"
                  detail="켜면 모든 스태프의 4번 탭이 현장접수로 열립니다"
                  disabled={switching || !session.season}
                  value={session.intakeDefault === "onsite"}
                  onChange={(on) => {
                    setSwitching(true);
                    void changeIntakeDefault(on ? "onsite" : "pre").then((ok) =>
                      toast.show({ message: ok ? (on ? "4번 탭이 현장접수로 열립니다" : "4번 탭이 사전접수로 열립니다") : "설정을 바꾸지 못했습니다" }),
                    ).finally(() => setSwitching(false));
                  }}
                />
              </Group>
            </View>
          ) : null}

          {staff ? (
            <View className="mb-group">
              <SectionTitle>관리 메뉴</SectionTitle>
              <Group>
                {APP_MENUS.map((m, i) => (
                  <View key={m.path}>
                    {i > 0 ? <Divider /> : null}
                    <NavRow title={m.title} detail={m.detail} onPress={() => router.push(m.path)} />
                  </View>
                ))}
              </Group>
              <Text className="pt-stack text-[13px] text-muted-foreground">접수시트의 도착 체크와 명단 수정은 명단 탭에서 교회를 눌러 합니다.</Text>
            </View>
          ) : null}

          {staff ? (
            <View className="mb-group">
              <SectionTitle>웹 화면으로 열리는 메뉴</SectionTitle>
              {base ? (
                <Group>
                  {menus.map((m, i) => (
                    <View key={m.path}>
                      {i > 0 ? <Divider /> : null}
                      <NavRow title={m.title} onPress={() => void WebBrowser.openBrowserAsync(`${base}${m.path}`)} />
                    </View>
                  ))}
                </Group>
              ) : (
                <Notice>웹 관리 화면 주소를 확인하지 못했습니다.</Notice>
              )}
              <Text className="pt-stack text-[13px] text-muted-foreground">웹 화면에서는 운영 비밀번호를 한 번 더 입력합니다.</Text>
            </View>
          ) : null}

          <SectionTitle>화면 모드</SectionTitle>
          <View className="mb-group">
            <SegmentedControl<Appearance>
              options={[
                { label: "시스템", value: "system" },
                { label: "라이트", value: "light" },
                { label: "다크", value: "dark" },
              ]}
              value={appearance}
              onChange={(v) => {
                setAppearance(v);
                applyAppearance(v);
              }}
            />
          </View>

          <Button variant="tinted" className="min-h-[52px]" onPress={() => void signOut()}>
            로그아웃
          </Button>
        </View>
      </ScrollView>
    </>
  );
}
