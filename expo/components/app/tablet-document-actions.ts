import * as Files from "expo-file-system/legacy";
import { printAsync } from "expo-print";
import { shareAsync } from "expo-sharing";
import { Alert } from "react-native";
import { parseDocument } from "@/lib/tablet-documents";

let active = false;
export async function openDocument(message: string) {
  if (active) return;
  active = true;
  try {
    const doc = parseDocument(message);
    if (doc.kind === "print") return await printAsync({ html: doc.html });
    if (!Files.cacheDirectory) throw Error("cache");
    const dir = Files.cacheDirectory + "camp-export-" + Date.now() + "/";
    const uri = dir + doc.name;
    await Files.makeDirectoryAsync(dir);
    try {
      await Files.writeAsStringAsync(uri, doc.data, { encoding: Files.EncodingType.Base64 });
      await shareAsync(uri, { dialogTitle: "파일 저장 또는 공유" });
    } finally {
      await Files.deleteAsync(dir, { idempotent: true });
    }
  } catch (error) {
    if (error instanceof Error && /cancel/i.test(error.message)) return;
    Alert.alert(
      "문서 처리",
      error instanceof Error && error.message === "size"
        ? "파일이 15MB를 넘습니다. 홈페이지에서 내려받아 주세요."
        : "문서를 열지 못했습니다. 홈페이지에서 다시 시도해 주세요.",
    );
  } finally {
    active = false;
  }
}
