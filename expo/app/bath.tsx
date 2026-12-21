import { CampBackground } from "@/components/app/CampBackground";
import { Stack } from "expo-router";
import { useState } from "react";
import { FlatList, KeyboardAvoidingView, Platform, RefreshControl, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { Badge, Group, LoadFailed, Notice, SectionTitle, SkeletonRows } from "@/components/app/parts";
import { Stepper, Toggle } from "@/components/native";
import { Button } from "@/components/ui/Button";
import { Input } from "@/components/ui/Input";
import { Text } from "@/components/ui/Text";
import { useToast } from "@/components/ui/Toast";
import { addBathCoupon, deleteBathCoupon, listBathCoupons, type ListBathCouponsOutput, updateBathCoupon } from "@/lib/api.gen";
import { apiMessage } from "@/lib/api-message";
import { won } from "@/lib/format";
import { success } from "@/lib/haptics";
import { isAuthError, signOut } from "@/lib/session";
import { useThemeColors } from "@/lib/theme";
import { useApi } from "@/lib/use-api";

type Coupon = ListBathCouponsOutput["coupons"][number];

/** 목욕쿠폰: 이름과 매수를 적어 판매를 기록하고, 받은 방법을 표시한다. */
export default function BathScreen() {
  const insets = useSafeAreaInsets();
  const colors = useThemeColors();
  const toast = useToast();
  const { data, failed, loading, refreshing, reload, refresh, setData } = useApi(listBathCoupons);
  const [name, setName] = useState("");
  const [qty, setQty] = useState(1);
  const [saving, setSaving] = useState(false);
  const [askDelete, setAskDelete] = useState<string | null>(null);

  const unit = data?.unitPrice ?? 0;
  const coupons = data?.coupons ?? [];
  const sum = (rows: Coupon[]) => rows.reduce((n, c) => n + c.amount, 0);

  const fail = (error: unknown, text: string) => {
    if (isAuthError(error)) void signOut();
    else toast.show({ message: apiMessage(error, text) });
  };

  const add = async () => {
    if (saving || !name.trim()) return;
    setSaving(true);
    try {
      const coupon = await addBathCoupon({ name: name.trim(), qty });
      setData((d) => ({ ...d, coupons: [coupon, ...d.coupons.filter(c => c.id !== coupon.id)] }));
      success();
      toast.show({ message: `${coupon.name} ${coupon.qty}매 ${won(coupon.amount)} 기록` });
      setName("");
      setQty(1);
    } catch (error) {
      fail(error, "기록하지 못했습니다. 다시 시도해 주세요.");
    } finally {
      setSaving(false);
    }
  };

  const mark = async (coupon: Coupon, change: { paidTransfer?: boolean; paidCash?: boolean }) => {
    if (saving) return;
    setSaving(true);
    const swap = (next: Coupon) => setData((d) => ({ ...d, coupons: d.coupons.map((c) => (c.id === next.id ? next : c)) }));
    swap({ ...coupon, ...change });
    try {
      swap(await updateBathCoupon({ id: coupon.id, ...change }));
    } catch (error) {
      swap(coupon);
      fail(error, "납부 표시를 저장하지 못했습니다. 다시 시도해 주세요.");
    } finally {
      setSaving(false);
    }
  };

  const remove = async (coupon: Coupon) => {
    if (saving) return;
    setSaving(true);
    setAskDelete(null);
    try {
      const result = await deleteBathCoupon({ id: coupon.id });
      setData((d) => ({ ...d, coupons: d.coupons.filter((c) => c.id !== coupon.id) }));
      toast.show({ message: result.deleted ? `${coupon.name} 기록을 삭제했습니다` : "이미 삭제된 기록입니다" });
    } catch (error) {
      fail(error, "삭제하지 못했습니다. 다시 시도해 주세요.");
    } finally {
      setSaving(false);
    }
  };

  const renderItem = ({ item }: { item: Coupon }) => (
    <View className="gap-stack rounded-card bg-card p-inset">
      <View className="flex-row items-center gap-item">
        <Text className="flex-1 text-[17px] text-foreground">{item.name}</Text>
        {item.weekday ? <Badge>{`${item.weekday}요일`}</Badge> : null}
        <Text className="text-[17px] font-semibold text-foreground">{`${item.qty}매 · ${won(item.amount)}`}</Text>
      </View>
      <Toggle disabled={saving} label="계좌이체로 받음" value={item.paidTransfer} onChange={(v) => void mark(item, { paidTransfer: v })} />
      <Toggle disabled={saving} label="현금으로 받음" value={item.paidCash} onChange={(v) => void mark(item, { paidCash: v })} />
      {askDelete === item.id ? (
        <View className="flex-row gap-item">
          <Button variant="tinted" className="flex-1" onPress={() => setAskDelete(null)}>
            그대로 두기
          </Button>
          <Button className="flex-1 bg-destructive active:bg-destructive/90" onPress={() => void remove(item)}>
            삭제
          </Button>
        </View>
      ) : (
        <Button variant="ghost" disabled={saving} onPress={() => setAskDelete(item.id)}>
          기록 삭제
        </Button>
      )}
    </View>
  );

  return (
    <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === "ios" ? "padding" : "height"} className="bg-background">
      <CampBackground />
      <Stack.Screen options={{ headerShown: true, title: "목욕쿠폰", headerBackTitle: "더보기" }} />
      <FlatList
        data={coupons}
        keyExtractor={(c) => c.id}
        renderItem={renderItem}
        keyboardShouldPersistTaps="handled"
        ItemSeparatorComponent={() => <View className="h-[8px]" />}
        contentInsetAdjustmentBehavior="automatic"
        contentContainerStyle={{ paddingHorizontal: 20, paddingTop: 16, paddingBottom: insets.bottom + 32 }}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={refresh} tintColor={colors.primary} />}
        ListHeaderComponent={
          <View className="gap-item pb-item">
            {failed && !data ? <LoadFailed what="목욕쿠폰 기록" onRetry={() => void reload()} /> : null}
            {loading && !data ? <SkeletonRows count={4} /> : null}
            {data ? (
              <>
                <Group className="gap-item p-inset">
                  <Input value={name} onChangeText={setName} placeholder="이름 또는 교회명" autoCorrect={false} accessibilityLabel="이름" />
                  <Stepper label="매수" detail={`1매 ${won(unit)}`} value={qty} min={1} max={999} onChange={setQty} format={(v) => `${v}매`} />
                  <Button className="min-h-[52px]" disabled={saving || !name.trim()} onPress={() => void add()}>
                    {saving ? "기록하는 중…" : `${won(qty * unit)} 기록`}
                  </Button>
                </Group>
                <View className="pt-inset">
                  <SectionTitle>{`판매 ${coupons.length}건 · ${coupons.reduce((n, c) => n + c.qty, 0)}매 · ${won(sum(coupons))}`}</SectionTitle>
                  <Text className="text-[13px] text-muted-foreground">
                    {`이체 ${won(sum(coupons.filter((c) => c.paidTransfer)))} · 현금 ${won(sum(coupons.filter((c) => c.paidCash)))}`}
                  </Text>
                </View>
              </>
            ) : null}
          </View>
        }
        ListEmptyComponent={data ? <Notice>아직 판매 기록이 없습니다. 위에서 이름과 매수를 적어 첫 기록을 남기세요.</Notice> : undefined}
      />
    </KeyboardAvoidingView>
  );
}
