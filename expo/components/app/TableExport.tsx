import { useRef, useState } from "react";
import { Alert } from "react-native";
import { Button } from "@/components/ui/Button";
import { exportMobileTable } from "@/lib/api.gen";
import { apiMessage } from "@/lib/api-message";
import { reportFile, reports, type Report } from "@/lib/report-table";
import { isAuthError, signOut, useReadySession } from "@/lib/session";
import { shareWorkbook } from "./OrderExport";
export function TableExport({ kind, ids = [] }: { kind: Report; ids?: string[] }) {
  const role = useReadySession()?.role;
  const [busy, setBusy] = useState(false);
  const lock = useRef(false);
  if (!["admin", "staff"].includes(role ?? "") || (kind === "roster" && !ids.length)) return null;
  const title = reports[kind].title;
  async function run() {
    if (lock.current) return;
    lock.current = true;
    setBusy(true);
    try {
      const { rows } = await exportMobileTable({ kind, ids });
      if (!rows.length) return Alert.alert("내보낼 자료가 없습니다.");
      await shareWorkbook(title, reportFile(kind, rows));
    } catch (e) {
      if (isAuthError(e)) void signOut();
      else Alert.alert("엑셀 내보내기 실패", apiMessage(e, "새로고침 후 다시 시도해 주세요."));
    } finally {
      lock.current = false;
      setBusy(false);
    }
  }
  return (
    <Button disabled={busy} variant="tinted" onPress={run}>
      {busy
        ? "엑셀 준비 중…"
        : title + (kind === "roster" ? " " + ids.length + "건" : " 전체") + " · 엑셀 저장·공유"}
    </Button>
  );
}
