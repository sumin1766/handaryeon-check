import { Stack } from "expo-router";
import { CampBackground } from "@/components/app/CampBackground";
import { HomepageOrders } from "@/components/app/HomepageOrders";

export default function OrdersScreen() {
  return <>
    <CampBackground />
    <Stack.Screen options={{ headerShown: true, title: "홈페이지 신청", headerBackTitle: "더보기" }} />
    <HomepageOrders />
  </>;
}
