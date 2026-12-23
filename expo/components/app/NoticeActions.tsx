import { useWindowDimensions } from "react-native";
import { useRef, useState } from "react";
import { Alert, FlatList, Modal, Pressable, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { Button } from "@/components/ui/Button";
import { Text } from "@/components/ui/Text";
import {
  previewHomepageNotice,
  sendHomepageNotice,
  type PreviewHomepageNoticeInput as Input,
  type PreviewHomepageNoticeOutput as Output,
} from "@/lib/api.gen";
import { apiMessage } from "@/lib/api-message";
import { won } from "@/lib/format";
import { isAuthError, signOut } from "@/lib/session";

const title = { roster: "명단 안내", fee: "회비 납부 요청", paid: "입금확인 발송" };
const reasons: Record<string, string> = {
  cancelled: "취소",
  linked: "명단 연결",
  invalid: "연락처 오류",
  sent: "기발송",
  duplicate: "번호 중복",
  review: "확인 필요",
  missing: "조회 불가",
  paid: "미납 대상 아님",
  unpaid: "결제 확인되지 않음",
  noinfo: "정보 부족",
};

export function NoticeStatus({ kind, status }: { kind: Input["kind"]; status: string | null }) {
  if (!status) return null;
  const style =
    status !== "sent"
      ? "bg-red-100 text-red-900"
      : kind === "fee"
        ? "bg-orange-100 text-orange-900"
        : "bg-violet-100 text-violet-900";
  return (
    <Text className={`rounded-full px-2 py-1 text-[13px] font-semibold ${style}`}>
      {title[kind]}{" "}
      {status === "sent" ? "발송됨" : status === "sending" ? "확인 중" : "발송 실패"}
    </Text>
  );
}

export function NoticeActions({
  seasonId,
  selected,
  filtered,
  supportsPaidNotice = false,
  clear,
  refresh,
}: {
  seasonId: string;
  selected: string[];
  filtered: boolean;
  supportsPaidNotice?: boolean;
  clear: () => void;
  refresh: () => void;
}) {
  const { width, fontScale } = useWindowDimensions();
  const compact = width / fontScale < 315;
  const [includeSent, toggle] = useState(false);
  const [preview, setPreview] = useState<{ input: Input; data: Output } | null>(null);
  const [confirm, setConfirm] = useState(false);
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState(false);
  const lock = useRef(false);
  const blocked = filtered && !selected.length;
  async function run(kind: Input["kind"], send = false) {
    if (lock.current || (!send && blocked) || (kind === "paid" && (!supportsPaidNotice || !selected.length))) return;
    if (send && (!preview || !confirm || !preview.data.templateReady || !preview.data.recipients.length)) return;
    if (send && JSON.stringify(preview?.input.orderNos ?? []) !== JSON.stringify(selected)) {
      setPreview(null);
      setConfirm(false);
      setMessage("선택이 바뀌었습니다. 대상을 다시 확인하세요.");
      return;
    }
    lock.current = true;
    setBusy(true);
    setMessage("");
    try {
      if (send && preview && confirm) {
        const result = await sendHomepageNotice({
          ...preview.input,
          version: preview.data.version,
        });
        setMessage(`${title[kind]} 접수 ${result.sent}건 · 실패 ${result.failed}건`);
        Alert.alert(
          "안내 발송 결과",
          `${title[kind]} 접수 ${result.sent}건 · 실패 ${result.failed}건`,
        );
        clear();
        toggle(false);
      } else if (!send) {
        const input: Input = {
          kind,
          seasonId,
          includeSent,
          ...(selected.length ? { orderNos: selected } : {}),
        };
        const data = await previewHomepageNotice(input);
        setConfirm(false);
        setPreview({ input, data });
      }
    } catch (error) {
      if (isAuthError(error)) void signOut();
      else
        setMessage(
          apiMessage(
            error,
            send
              ? "발송 결과를 확인할 수 없습니다. 이력을 확인한 후 다시 시도하세요."
              : "대상 조회에 실패했습니다.",
          ),
        );
    } finally {
      if (send) {
        toggle(false);
        setPreview(null);
        setConfirm(false);
        refresh();
      }
      setBusy(false);
      lock.current = false;
    }
  }
  const close = () => {
    if (!lock.current) {
      setPreview(null);
      toggle(false);
    }
  };
  return (
    <View className="gap-1 rounded-card bg-card px-3 py-2">
      <View className="flex-row items-center justify-between">
        <Text className="font-bold text-primary">
          {selected.length ? `${selected.length}건 선택` : "전체 대상"}
        </Text>
        <Pressable
          accessibilityRole="checkbox"
          accessibilityState={{ checked: includeSent }}
          onPress={() => toggle(!includeSent)}
          disabled={busy}
          className="min-h-[44px] flex-row gap-1 items-center"
        >
          <View
            className={
              includeSent
                ? "w-5 h-5 rounded bg-primary items-center justify-center"
                : "w-5 h-5 rounded border border-gray-400"
            }
          >
            {includeSent ? <Text className="text-white font-bold">✓</Text> : null}
          </View>
          <Text className="text-[13px] text-foreground">기발송 포함</Text>
        </Pressable>
        {selected.length ? (
          <Button className="px-1" variant="ghost" disabled={busy} onPress={clear}>
            선택 해제
          </Button>
        ) : null}
      </View>
      <View className={compact ? "gap-2" : "flex-row gap-2"}>
        {(["roster", "fee"] as const).map((k) => (
          <Button
            key={k}
            variant={k === "fee" ? "tinted" : "default"}
            className={compact ? "px-1" : "flex-1 px-1"}
            disabled={busy || blocked}
            onPress={() => void run(k)}
          >
            {k === "roster" ? "명단 제출 요청" : "회비 납부 요청"}
          </Button>
        ))}
      </View>
      {selected.length ? (
        <Button testID="send-paid-notice" variant="tinted" disabled={busy || !supportsPaidNotice} onPress={() => void run("paid")}>
          {`입금확인 발송(${selected.length})`}
        </Button>
      ) : null}
      {selected.length && !supportsPaidNotice ? (
        <Text className="text-muted-foreground">입금확인 발송은 웹 서버 업데이트 후 사용할 수 있어요.</Text>
      ) : null}
      {message || busy ? <Text className="text-primary">{message || "처리 중…"}</Text> : null}
      {preview ? (
        <Modal visible animationType="slide" onRequestClose={close}>
          <SafeAreaView style={{ flex: 1 }} className="bg-background">
            <View className="flex-1 gap-3 p-4">
              <Text className="text-xl font-bold text-foreground">
                {title[preview.input.kind]} · {preview.input.orderNos ? "선택" : "전체"} 대상
              </Text>
              <Text className="text-foreground">
                발송 {preview.data.recipients.length}건 · 재발송 {preview.data.resendCount}건 포함 ·
                제외 {preview.data.excluded.length}건
              </Text>
              <Text className="text-muted-foreground">
                {preview.input.kind === "fee"
                  ? "미납 주문별로 발송합니다."
                  : preview.input.kind === "paid"
                    ? "선택한 결제 완료 주문별로 발송합니다."
                    : "같은 번호에는 한 번만 발송합니다."}
              </Text>
              <FlatList
                className="flex-1"
                data={[...preview.data.recipients, ...preview.data.excluded]}
                keyExtractor={(_, i) => String(i)}
                renderItem={({ item: r }) => (
                  <View className="mb-2 gap-1 rounded-card bg-card p-3">
                    <Text className="font-semibold text-foreground">
                      {r.church || "교회명 없음"}
                    </Text>
                    {"reason" in r ? (
                      <Text className="text-muted-foreground">
                        제외 · {reasons[r.reason] ?? r.reason}
                      </Text>
                    ) : (
                      <Text className="text-foreground">
                        {r.review ? "명단 확인 필요 · " : ""}
                        {r.manager} · {r.phone}
                        {r.quantity !== undefined ? " · " + r.quantity + "명" : ""}
                        {r.amount !== null ? " · " + won(r.amount) : ""}
                      </Text>
                    )}
                  </View>
                )}
              />
              {!preview.data.templateReady ? (
                <Text className="text-destructive">템플릿 승인 또는 발송 설정이 필요합니다.</Text>
              ) : preview.data.recipients.length ? (
                <>
                  {confirm ? (
                    <Text className="font-semibold text-destructive">
                      실제 알림톡을 발송합니다. 대상과 재발송 건수를 확인하셨나요?
                    </Text>
                  ) : null}
                  <Button
                    disabled={busy}
                    onPress={() =>
                      confirm ? void run(preview.input.kind, true) : setConfirm(true)
                    }
                  >
                    {busy
                      ? "발송 중…"
                      : confirm
                        ? `${title[preview.input.kind]} · ${preview.data.recipients.length}건 발송`
                        : "발송 전 최종 확인"}
                  </Button>
                </>
              ) : (
                <Text className="text-foreground">발송 대상이 없습니다.</Text>
              )}
              <Button variant="ghost" disabled={busy} onPress={close}>
                닫기
              </Button>
            </View>
          </SafeAreaView>
        </Modal>
      ) : null}
    </View>
  );
}
