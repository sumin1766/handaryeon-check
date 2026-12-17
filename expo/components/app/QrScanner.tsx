import { CameraView, useCameraPermissions } from "expo-camera";
import { useRef } from "react";
import { Linking, View } from "react-native";

import { Button } from "@/components/ui/Button";
import { Text } from "@/components/ui/Text";

import { Icon } from "./parts";

/**
 * The camera view for reading a church's QR code. The camera is asked for only after the person taps 계속,
 * and manual entry below this view keeps check-in working without it.
 */
export function QrScanner({ paused, onCode }: { paused: boolean; onCode: (code: string) => void }) {
  const [permission, request] = useCameraPermissions();
  const last = useRef<{ code: string; at: number }>({ code: "", at: 0 });

  if (!permission?.granted) {
    const blocked = !!permission && !permission.canAskAgain;
    return (
      <View className="items-center gap-item rounded-hero bg-card p-margin">
        <Icon sf="qrcode.viewfinder" md="qr_code_scanner" size={44} />
        <Text className="text-center text-[17px] font-semibold text-foreground">QR 코드를 읽으려면 카메라가 필요합니다</Text>
        <Text className="text-center text-[15px] text-muted-foreground">
          {blocked ? "카메라 사용이 꺼져 있습니다. 설정에서 카메라를 허용하거나 아래에 코드를 직접 입력해 주세요." : "교회 담당자가 보여 주는 접수 QR을 비추면 바로 체크인 화면이 열립니다."}
        </Text>
        <Button className="min-h-[52px] self-stretch" onPress={() => (blocked ? void Linking.openSettings() : void request())}>
          {blocked ? "설정 열기" : "계속"}
        </Button>
      </View>
    );
  }

  return (
    <View className="overflow-hidden rounded-hero bg-black" style={{ aspectRatio: 1 }} accessibilityLabel="QR 코드 카메라">
      <CameraView
        style={{ flex: 1 }}
        facing="back"
        barcodeScannerSettings={{ barcodeTypes: ["qr"] }}
        onBarcodeScanned={
          paused
            ? undefined
            : ({ data }) => {
                // The camera reports the same code many times a second; pass each one on once.
                const now = Date.now();
                if (data === last.current.code && now - last.current.at < 3000) return;
                last.current = { code: data, at: now };
                onCode(data);
              }
        }
      />
    </View>
  );
}
