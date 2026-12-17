import { useFocusEffect } from "expo-router";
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

// 아직 앱 전용 화면이 없는 관리 메뉴: 같은 데이터의 웹 관리 화면을 앱 안에서 연다.
const WEB_MENUS: { title: string; path: string; adminOnly?: boolean }[] = [
  { title: "사전접수 입력", path: "/pre-registration" },
  { title: "홈페이지 신청 관리", path: "/homepage-orders" },
  { title: "접수시트", path: "/intake-sheet" },
  { title: "명단 수정", path: "/rosters" },
  { title: "숙소배치", path: "/lodgings" },
  { title: "장소배치", path: "/places" },
  { title: "이름표 출력", path: "/nametags" },
  { title: "목욕쿠폰", path: "/bath-coupons" },
  { title: "영수증", path: "/receipt" },
  { title: "사전접수 폼", path: "/apply-form" },
  { title: "설정", path: "/settings", adminOnly: true },
];

export default function MoreScreen() {
  const insets = useTabInsets();
  const toast = useToast();
  const session = useReadySession();
  const [appearance, setAppearance] = useState<Appearance>("system");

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
    <ScrollView
      className="flex-1 bg-background"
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
                value={session.intakeDefault === "onsite"}
                onChange={(on) => {
                  void changeIntakeDefault(on ? "onsite" : "pre").then((ok) =>
                    toast.show({ message: ok ? (on ? "4번 탭이 현장접수로 열립니다" : "4번 탭이 사전접수로 열립니다") : "설정을 바꾸지 못했습니다" }),
                  );
                }}
              />
            </Group>
          </View>
        ) : null}

        {staff ? (
          <View className="mb-group">
            <SectionTitle>관리 메뉴 (웹 화면으로 열림)</SectionTitle>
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
  );
}
