import { startPhoneSync } from "@/lib/phone-sync";
import { CampBackground } from "@/components/app/CampBackground";
import { Fragment, type ReactNode, useEffect } from "react";
import { AppState, View } from "react-native";

import { Button } from "@/components/ui/Button";
import { Text } from "@/components/ui/Text";
import { bootSession, refreshSession, useSession } from "@/lib/session";

import { LoginScreen } from "./LoginScreen";

/** Shows the app only after the saved password is confirmed; otherwise the password screen. */
export function SessionGate({ children }: { children: ReactNode }) {
  const session = useSession();
  useEffect(() => {
    if (session.status === "ready") return startPhoneSync();
  }, [session.status]);

  useEffect(() => {
    void bootSession();
    const sub = AppState.addEventListener("change", (s) => {
      if (s === "active") void refreshSession();
    });
    return () => sub.remove();
  }, []);

  if (session.status === "ready") return <Fragment key={session.role + ":" + session.season?.id}>{children}</Fragment>;
  if (session.status === "locked") return <LoginScreen />;
  return (
    <View className="flex-1 items-center justify-center gap-item bg-background p-margin">
      <CampBackground />
      <Text className="text-[28px] font-bold text-foreground">한다련 캠프</Text>
      {session.status === "unreachable" ? (
        <>
          <Text className="text-center text-[15px] text-muted-foreground">서버에 연결하지 못했습니다. 인터넷 연결을 확인해 주세요.</Text>
          <Button variant="tinted" onPress={() => void bootSession()}>
            다시 시도
          </Button>
        </>
      ) : (
        <Text className="text-[15px] text-muted-foreground">확인하는 중…</Text>
      )}
    </View>
  );
}
