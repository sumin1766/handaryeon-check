import { useRef, useState } from "react";
import { View } from "react-native";

import { SegmentedControl, Toggle } from "@/components/native";
import { Button } from "@/components/ui/Button";
import { Input } from "@/components/ui/Input";
import { Text } from "@/components/ui/Text";
import { createOnsiteChurch, getQuickOnsite } from "@/lib/api.gen";
import { apiMessage } from "@/lib/api-message";
import { success } from "@/lib/haptics";
import { isAuthError, signOut, useReadySession } from "@/lib/session";
import { useApi } from "@/lib/use-api";
import { LoadFailed, Notice, SectionTitle, SkeletonRows } from "./parts";

export type Registration = { id: string; church: string; count: number; lodging: number };

export function QuickOnsite({ onDone }: { onDone: (value: Registration) => void }) {
  const session = useReadySession();
  const { data, loading, failed, reload } = useApi(getQuickOnsite);
  const [kind, setKind] = useState<"department" | "adult">("department");
  const [selected, setSelected] = useState("");
  const [name, setName] = useState("");
  const [gender, setGender] = useState<"M" | "F" | null>(null);
  const [stay, setStay] = useState(false);
  const [message, setMessage] = useState("");
  const [saving, setSaving] = useState(false);
  const inFlight = useRef(false);
  if (failed) return <LoadFailed what="세계로 부서" onRetry={() => void reload()} />;
  if (loading || !data) return <SkeletonRows />;
  if (data.seasonId !== session?.season?.id)
    return <Notice>시즌이 변경되었습니다. 더보기에서 시즌을 확인해 주세요.</Notice>;

  const adult = kind === "adult";
  const department = data.departments.find((d) => d.id === selected);
  const ready = adult ? data.adultAvailable : !!department;
  const submit = async () => {
    if (inFlight.current || !ready || !gender || !name.trim()) return;
    const church = adult ? "세계로교회" : department!.name;
    const lodging = !adult && stay;
    inFlight.current = true;
    setSaving(true);
    setMessage("");
    try {
      const result = await createOnsiteChurch({
        churchName: church,
        seasonId: data.seasonId,
        quick: kind,
        departmentId: adult ? undefined : selected,
        people: [{ name: name.trim(), gender, ageGroup: adult ? "adult" : "student", lodging }],
      });
      onDone({
        id: result.churchId,
        church: church + "(" + name.trim() + ")",
        count: result.count,
        lodging: Number(lodging),
      });
      success();
      setName("");
      setGender(null);
      setStay(false);
    } catch (error) {
      if (isAuthError(error)) void signOut();
      else
        setMessage(
          apiMessage(error, "등록 결과를 확인하지 못했습니다. 다시 등록하기 전에 현장접수 목록을 확인해 주세요."),
        );
    } finally {
      inFlight.current = false;
      setSaving(false);
    }
  };

  return (
    <View className="gap-item" pointerEvents={saving ? "none" : "auto"}>
      <SectionTitle>세계로 빠른 등록</SectionTitle>
      <SegmentedControl<"department" | "adult">
        options={[
          { label: "교육부서", value: "department" },
          { label: "어른성도", value: "adult" },
        ]}
        value={kind}
        onChange={(value) => {
          setKind(value);
          setMessage("");
        }}
      />
      {adult ? (
        <Notice>
          {data.adultAvailable
            ? "어른성도는 비숙박으로 등록됩니다."
            : "현재 시즌에 교단이 없는 세계로교회가 필요합니다."}
        </Notice>
      ) : data.departments.length ? (
        <View className="gap-inline">
          <Text className="text-muted-foreground">부서를 선택해 주세요</Text>
          {data.departments.map((d) => (
            <Button key={d.id} variant={selected === d.id ? "default" : "tinted"} onPress={() => setSelected(d.id)}>
              {[d.name, d.denomination].filter(Boolean).join(" · ")}
            </Button>
          ))}
        </View>
      ) : (
        <Notice>현재 시즌에 등록된 세계로 부서가 없습니다.</Notice>
      )}
      {ready ? (
        <>
          <Input
            value={name}
            onChangeText={setName}
            maxLength={60}
            autoCorrect={false}
            editable={!saving}
            accessibilityLabel="빠른 등록 이름"
            placeholder={adult ? "어른성도 이름" : "학생 이름"}
            className="bg-card"
          />
          <View className="flex-row gap-item">
            {(["M", "F"] as const).map((g) => (
              <Button
                key={g}
                className="flex-1"
                variant={gender === g ? "default" : "tinted"}
                onPress={() => setGender(g)}
              >
                {g === "M" ? "남" : "여"}
              </Button>
            ))}
          </View>
          {!adult && <Toggle label="숙박" value={stay} onChange={setStay} />}
          {message ? <Text className="text-destructive">{message}</Text> : null}
          <Button disabled={!gender || !name.trim() || saving} onPress={() => void submit()}>
            {saving ? "등록 중…" : "1명 현장접수 등록"}
          </Button>
        </>
      ) : null}
    </View>
  );
}
