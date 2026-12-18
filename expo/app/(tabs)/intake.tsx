import { HomepageOrders } from "@/components/app/HomepageOrders";
import { useTabInsets } from "@/lib/use-tab-insets";
import { useFocusEffect, useLocalSearchParams } from "expo-router";
import { useCallback, useEffect, useState } from "react";
import { View } from "react-native";

import { OnsiteForm } from "@/components/app/OnsiteForm";
import { ScreenTitle } from "@/components/app/parts";
import { PreRegList } from "@/components/app/PreRegList";
import { SegmentedControl } from "@/components/native";
import { type IntakeMode, refreshSession, useReadySession } from "@/lib/session";

type Mode = IntakeMode | "orders";
/**
 * 접수 탭: 홈페이지 신청, 사전접수 관리와 현장접수를 위쪽 전환으로 오간다.
 * 처음 열리는 쪽은 전체관리자가 더보기에서 정한 값이고, 한 번 고른 쪽은 앱을 쓰는 동안 유지된다.
 */
export default function IntakeScreen() {
  const session = useReadySession();
  useFocusEffect(useCallback(() => { void refreshSession(); }, []));
  const [picked, setPicked] = useState<Mode | null>(null);
  const { filter, request } = useLocalSearchParams<{ filter?: string; request?: string }>();
  useEffect(() => {
    if (request) setPicked("pre");
  }, [request]);
  const canView = session?.role === "staff" || session?.role === "admin";
  const insets = useTabInsets();
  const mode = picked === "orders" && !canView ? "pre" : picked ?? session?.intakeDefault ?? "pre";

  const header = (
    <View className="gap-item">
      <ScreenTitle title={mode === "onsite" ? "현장접수" : "사전접수"} caption={session?.season?.name} />
      <SegmentedControl<Mode>
        options={[
          ...(canView ? [{ label: "홈페이지 신청", value: "orders" as const }] : []),
          { label: "사전접수 관리", value: "pre" },
          { label: "현장접수", value: "onsite" },
        ]}
        value={mode}
        onChange={setPicked}
      />
    </View>
  );

  const initial = filter === "submitted" || filter === "needs_review" || filter === "unpaid" || filter === "applied" ? filter : "all";
  return (
    <View style={{ flex: 1 }}>
      {mode === "orders" && <HomepageOrders header={header} tabInsets={insets} />}
      {mode === "pre" && <PreRegList key={request} initial={initial} header={header} />}
      <View style={{ flex: 1, display: mode === "onsite" ? "flex" : "none" }}>
        <OnsiteForm header={header} />
      </View>
    </View>
  );
}
