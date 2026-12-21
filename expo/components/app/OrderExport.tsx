import { useRef, useState } from "react";
import { Alert, Clipboard, View } from "react-native";
import { requireOptionalNativeModule } from "expo-modules-core";
import { File, Paths } from "expo-file-system";
import { shareAsync, isAvailableAsync } from "expo-sharing";
import { Button } from "@/components/ui/Button";
import { Text } from "@/components/ui/Text";
import { clipboardTable, workbook, kst, type Order } from "@/lib/order-table";
import { phone, won } from "@/lib/format";

const rich = requireOptionalNativeModule<{
  copyTable: (text: string, html: string) => Promise<void>;
}>("CampClipboard");
export function OrderExport({
  rows,
  label,
  unpaid,
}: {
  rows: Order[];
  label: string;
  unpaid: boolean;
}) {
  const [info, setInfo] = useState("");
  const lock = useRef(false);
  const [busy, setBusy] = useState(false);
  async function run(kind: "xlsx" | "table" | "csv" | "short") {
    if (lock.current || !rows.length) return;
    lock.current = true;
    setBusy(true);
    setInfo("");
    try {
      if (kind === "xlsx") {
        if (!(await isAvailableAsync())) throw Error("share");
        const file = new File(
          Paths.cache,
          "홈페이지신청_" +
            label +
            "_" +
            kst(new Date().toISOString()).replace(/[-: ]/g, "") +
            ".xlsx",
        );
        try {
          file.create({ overwrite: true });
          file.write(workbook(rows));
          await shareAsync(file.uri, {
            mimeType: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
            UTI: "org.openxmlformats.spreadsheetml.sheet",
            dialogTitle: "엑셀 파일 저장 또는 공유",
          });
        } finally {
          if (file.exists) file.delete();
        }
      } else {
        const { plain, html } =
          kind === "short"
            ? {
                plain: [
                  `회비 미납 ${rows.length}건 · ${won(rows.reduce((a, r) => a + r.totalPrice, 0))}`,
                  ...rows.map((o) =>
                    [o.churchName, o.managerName, phone(o.managerPhone), won(o.totalPrice)].join(
                      " · ",
                    ),
                  ),
                ].join("\n"),
                html: "",
              }
            : clipboardTable(rows, kind === "csv");
        if (rich && kind === "table") await rich.copyTable(plain, html);
        else Clipboard.setString(plain);
        setInfo(
          `${rows.length}건 ${kind === "table" ? "표" : kind === "short" ? "미납 요약" : "CSV"} 복사 완료`,
        );
      }
    } catch {
      Alert.alert("내보내기 실패", "기기 저장 공간과 공유 설정을 확인하고 다시 시도해 주세요.");
    } finally {
      setBusy(false);
      lock.current = false;
    }
  }
  const disabled = busy || !rows.length;
  return (
    <View className="gap-1">
      <View className="flex-row gap-2">
        <Button
          disabled={disabled}
          className="flex-1 px-1"
          variant="tinted"
          onPress={() => void run("xlsx")}
        >
          엑셀 저장·공유
        </Button>
        <Button
          disabled={disabled}
          className="flex-1 px-1"
          variant="tinted"
          onPress={() => void run("table")}
        >
          표 복사
        </Button>
        <Button
          disabled={disabled}
          className="px-2"
          variant="ghost"
          onPress={() => void run("csv")}
        >
          CSV 복사
        </Button>
      </View>
      {unpaid ? (
        <Button disabled={disabled} variant="ghost" onPress={() => void run("short")}>
          미납 요약 복사
        </Button>
      ) : null}
      {info ? (
        <Text accessibilityLiveRegion="polite" className="text-primary text-[13px]">
          {info}
        </Text>
      ) : null}
    </View>
  );
}
