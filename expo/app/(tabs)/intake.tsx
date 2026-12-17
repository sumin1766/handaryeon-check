import { useState } from "react";
import { View } from "react-native";

import { OnsiteForm } from "@/components/app/OnsiteForm";
import { ScreenTitle } from "@/components/app/parts";
import { PreRegList } from "@/components/app/PreRegList";
import { SegmentedControl } from "@/components/native";
import { type IntakeMode, useReadySession } from "@/lib/session";

/**
 * 접수 탭: 사전접수 관리와 현장접수를 위쪽 전환으로 오간다.
 * 처음 열리는 쪽은 전체관리자가 더보기에서 정한 값이고, 한 번 고른 쪽은 앱을 쓰는 동안 유지된다.
 */
export default function IntakeScreen() {
  const session = useReadySession();
  const [picked, setPicked] = useState<IntakeMode | null>(null);
  const mode = picked ?? session?.intakeDefault ?? "pre";

  const header = (
    <View className="gap-item">
      <ScreenTitle title={mode === "pre" ? "사전접수" : "현장접수"} caption={session?.season?.name} />
      <SegmentedControl<IntakeMode>
        options={[
          { label: "사전접수 관리", value: "pre" },
          { label: "현장접수", value: "onsite" },
        ]}
        value={mode}
        onChange={setPicked}
      />
    </View>
  );

  return mode === "pre" ? <PreRegList header={header} /> : <OnsiteForm header={header} />;
}
