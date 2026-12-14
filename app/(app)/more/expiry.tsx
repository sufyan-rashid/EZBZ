import { useCallback, useState } from "react";
import { View, Pressable, FlatList, StyleSheet, RefreshControl } from "react-native";
import { useFocusEffect, useRouter } from "expo-router";
import { Text } from "../../../src/components/translated";
import { SegmentedControl } from "../../../src/components/segmented-control";
import { useBusiness } from "../../../src/hooks/useBusiness";
import { supabase } from "../../../src/lib/supabase";
import { can } from "../../../src/lib/permissions";
import { theme } from "../../../src/lib/theme";
import { formatQuantity, type UnitType } from "../../../src/lib/units";
import { daysLeft, expiryLabel, formatExpiry, type BatchRow } from "../../../src/lib/expiry";

type Filter = "soon" | "all";

// Medicine batches that have expired or will soon, the earliest first, so the
// shop can sell them first or return them to the supplier in time.
export default function ExpiryList() {
  const router = useRouter();
  const { business, permissions } = useBusiness();
  const [rows, setRows] = useState<BatchRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [filter, setFilter] = useState<Filter>("soon");
  const alertDays = business?.expiry_alert_days ?? 180;

  const load = useCallback(async () => {
    if (!business) return;
    setLoading(true);
    const { data } = await supabase.rpc("get_batch_stock", { p_business_id: business.id });
    setRows(((data as BatchRow[] | null) ?? []).filter((r) => Number(r.remaining) > 0));
    setLoading(false);
  }, [business]);

  useFocusEffect(
    useCallback(() => {
      load();
    }, [load]),
  );

  const shown = filter === "soon" ? rows.filter((r) => daysLeft(r.expiry_date) <= alertDays) : rows;
  const expired = rows.filter((r) => daysLeft(r.expiry_date) < 0).length;
  const canReturn = can(permissions, "purchases", "add");

  return (
    <FlatList
      style={styles.container}
      contentContainerStyle={{ padding: theme.spacing.lg, paddingBottom: theme.spacing.xl }}
      data={shown}
      keyExtractor={(r) => r.id}
      refreshControl={<RefreshControl refreshing={loading} onRefresh={load} />}
      ListHeaderComponent={
        <View style={{ marginBottom: theme.spacing.md }}>
          <SegmentedControl
            options={[
              { label: "Expiring soon", value: "soon" },
              { label: "All batches", value: "all" },
            ]}
            value={filter}
            onChange={setFilter}
          />
          <Text style={styles.hint}>
            {filter === "soon"
              ? `Batches that expire in the next ${Math.round(alertDays / 30)} months, or already have. Sell these first.`
              : "Every batch still in stock, the earliest expiry first."}
          </Text>
          {expired > 0 && <Text style={styles.expiredNote}>{`${expired} batches have expired. Don't sell them.`}</Text>}
          {canReturn && shown.length > 0 && (
            <Pressable onPress={() => router.push("/(app)/more/purchases/supplier-return" as any)}>
              <Text style={styles.link}>Return expired stock to the supplier ›</Text>
            </Pressable>
          )}
        </View>
      }
      ListEmptyComponent={
        loading ? null : (
          <Text style={styles.empty}>
            {filter === "soon"
              ? "Nothing expires soon."
              : "No batches yet. Enter the batch and expiry when stock comes in (New Purchase), or on a product's page."}
          </Text>
        )
      }
      renderItem={({ item }) => {
        const n = daysLeft(item.expiry_date);
        const color = n < 0 ? theme.colors.error : n <= alertDays ? "#B45309" : theme.colors.muted;
        const info = { unit_type: item.unit_type as UnitType, unit: item.unit, pack_size: item.pack_size, pack_price: null };
        return (
          <Pressable style={styles.row} onPress={() => router.push(`/(app)/products/${item.product_id}` as any)}>
            <View style={{ flex: 1, minWidth: 0 }}>
              <Text style={styles.name}>{item.product_name}</Text>
              <Text style={styles.sub}>
                {`${item.batch_no ? `Batch ${item.batch_no} · ` : ""}Left: ${formatQuantity(Number(item.remaining), info)}`}
              </Text>
            </View>
            <View style={{ alignItems: "flex-end" }}>
              <Text style={[styles.date, { color }]}>{formatExpiry(item.expiry_date)}</Text>
              <Text style={[styles.sub, { color }]}>{expiryLabel(item.expiry_date)}</Text>
            </View>
          </Pressable>
        );
      }}
    />
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: theme.colors.background },
  hint: { color: theme.colors.muted, fontSize: 12, marginTop: 8 },
  expiredNote: { color: theme.colors.error, fontWeight: "600", marginTop: 8 },
  link: { color: theme.colors.primary, fontWeight: "600", marginTop: 8 },
  empty: { color: theme.colors.muted, textAlign: "center", marginTop: theme.spacing.xl },
  row: {
    flexDirection: "row",
    alignItems: "center",
    gap: theme.spacing.md,
    backgroundColor: theme.colors.surface,
    borderWidth: 1,
    borderColor: theme.colors.border,
    borderRadius: theme.radius.md,
    padding: theme.spacing.md,
    marginBottom: theme.spacing.sm,
  },
  name: { fontWeight: "600", color: theme.colors.text },
  sub: { color: theme.colors.muted, fontSize: 12, marginTop: 2 },
  date: { fontWeight: "700" },
});
