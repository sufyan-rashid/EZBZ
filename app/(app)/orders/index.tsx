import { useCallback, useState } from "react";
import { View, FlatList, Pressable, StyleSheet } from "react-native";
import { Text } from "../../../src/components/translated";
import { useFocusEffect, useRouter } from "expo-router";
import { supabase } from "../../../src/lib/supabase";
import { useBusiness } from "../../../src/hooks/useBusiness";
import { useSubscription } from "../../../src/hooks/useSubscription";
import { useOfflineSync } from "../../../src/hooks/useOfflineSync";
import { SearchInput } from "../../../src/components/search-input";
import { SegmentedControl } from "../../../src/components/segmented-control";
import { Button } from "../../../src/components/button";
import { can } from "../../../src/lib/permissions";
import { formatCurrency } from "../../../src/lib/currency";
import { theme } from "../../../src/lib/theme";
import { monoFont } from "../../../src/lib/fonts";
import { useIsDesktop } from "../../../src/hooks/useIsDesktop";
import { Cell, ListHeader, ListRow, StatusPill, listStyles, type Column } from "../../../src/components/list-table";

const COLUMNS: Column[] = [
  { label: "Order", flex: 1 },
  { label: "Customer", flex: 2 },
  { label: "Date", flex: 1.2 },
  { label: "Total", flex: 1, align: "right" },
  { label: "Status", flex: 1.2, align: "right" },
];

type Order = {
  id: string;
  order_number: string;
  status: string;
  total: number;
  amount_paid: number;
  credited_amount: number;
  created_at: string;
  customers: { name: string } | null;
  bill_to: string | null;
};

export default function OrdersList() {
  const { business, permissions } = useBusiness();
  const { hasModule } = useSubscription();
  const { pendingOrderCount, pendingOrderTotal } = useOfflineSync();
  const router = useRouter();
  const canAdd = can(permissions, "orders", "add");
  const isDesktop = useIsDesktop();
  const [orders, setOrders] = useState<Order[]>([]);
  const [loaded, setLoaded] = useState(false);
  const [search, setSearch] = useState("");
  const [filter, setFilter] = useState<"all" | "today" | "week" | "udhaar" | "cancelled">("all");

  const load = useCallback(async () => {
    if (!business) return;
    let query = supabase
      .from("orders")
      .select("id, order_number, status, total, amount_paid, credited_amount, created_at, bill_to, customers(name)")
      .eq("business_id", business.id)
      // Old udhaar entries live on the customer's khata, not in sales.
      .neq("kind", "opening_balance")
      .order("created_at", { ascending: false });
    const { data, error } = await query;
    if (error) console.log("Error fetching orders:", error.message);
    setOrders((data as any) ?? []);
    setLoaded(true);
  }, [business?.id]);

  // Search by order number or customer, and quick filters, on the loaded list.
  const startOfToday = new Date();
  startOfToday.setHours(0, 0, 0, 0);
  const weekAgo = new Date(startOfToday.getTime() - 6 * 86400000);
  const q = search.trim().toLowerCase();
  const visibleOrders = orders.filter((o) => {
    const due = Number(o.total) - Number(o.amount_paid) - Number(o.credited_amount ?? 0);
    if (filter === "today" && new Date(o.created_at) < startOfToday) return false;
    if (filter === "week" && new Date(o.created_at) < weekAgo) return false;
    if (filter === "udhaar" && !(o.status !== "cancelled" && due > 0.005)) return false;
    if (filter === "cancelled" && o.status !== "cancelled") return false;
    if (q && !o.order_number.toLowerCase().includes(q) && !(o.customers?.name ?? o.bill_to ?? "walk-in").toLowerCase().includes(q)) return false;
    return true;
  });

  useFocusEffect(
    useCallback(() => {
      load();
    }, [load]),
  );

  if (!can(permissions, "orders", "view")) {
    return (
      <View style={styles.centered}>
        <Text style={{ color: theme.colors.muted }}>
          You don&apos;t have permission to view orders.
        </Text>
      </View>
    );
  }

  return (
    <View style={styles.container}>
      <View style={styles.headerRow}>
        <SearchInput style={styles.search} placeholder="Search order or customer..." value={search} onChangeText={setSearch} />
        {canAdd && hasModule("sales") && (
          <Button title="+ New" size="sm" onPress={() => router.push("/(app)/orders/new")} />
        )}
        {canAdd && hasModule("invoice") && (
          <Button
            title="+ Bill"
            size="sm"
            variant={hasModule("sales") ? "outline" : undefined}
            onPress={() => router.push("/(app)/orders/invoice")}
          />
        )}
      </View>
      {pendingOrderCount > 0 && (
        <Pressable style={styles.pendingBanner} onPress={() => router.push("/(app)/more/pending-sync", { withAnchor: true })}>
          <Text style={styles.pendingBannerText}>
            {pendingOrderCount} sale{pendingOrderCount === 1 ? "" : "s"} waiting to sync
            {pendingOrderTotal > 0 ? ` (~${formatCurrency(pendingOrderTotal)})` : ""} — tap to review
          </Text>
        </Pressable>
      )}
      <SegmentedControl
        options={[
          { label: "All", value: "all" },
          { label: "Today", value: "today" },
          { label: "7 days", value: "week" },
          // Udhaar needs the khata.
          ...(hasModule("khata") ? [{ label: "Udhaar", value: "udhaar" as const }] : []),
          { label: "Cancelled", value: "cancelled" },
        ]}
        value={filter}
        onChange={setFilter}
      />
      <FlatList
        refreshing={false}
        onRefresh={load}
        data={visibleOrders}
        keyExtractor={(item) => item.id}
        style={listStyles.card}
        // Room under the last row so the floating New sale button never covers it.
        contentContainerStyle={isDesktop ? undefined : { paddingBottom: 80 }}
        ListHeaderComponent={isDesktop && orders.length > 0 ? <ListHeader columns={COLUMNS} /> : null}
        ListEmptyComponent={
          !loaded ? (
            <View style={listStyles.emptyBox}>
              <Text style={listStyles.emptyText}>Loading…</Text>
            </View>
          ) : orders.length > 0 ? (
            <View style={listStyles.emptyBox}>
              <Text style={listStyles.emptyText}>No orders match.</Text>
            </View>
          ) : (
          <View style={listStyles.emptyBox}>
            <Text style={listStyles.emptyText}>No orders yet.</Text>
            {canAdd && (
              <Button
                title={hasModule("sales") ? "Create Order" : "New bill"}
                onPress={() => router.push(hasModule("sales") ? "/(app)/orders/new" : "/(app)/orders/invoice")}
              />
            )}
          </View>
          )
        }
        renderItem={({ item }) => {
          const due = Math.max(0, item.total - item.amount_paid - Number(item.credited_amount ?? 0));
          const pill =
            item.status === "cancelled" ? (
              <StatusPill tone="muted" label="Cancelled" />
            ) : due > 0 ? (
              <StatusPill tone="warning" label={`Due ${formatCurrency(due)}`} />
            ) : (
              <StatusPill tone="success" label="Paid" />
            );
          const date = new Date(item.created_at).toLocaleDateString(undefined, { day: "numeric", month: "short", year: "numeric" });
          const open = () => router.push(`/(app)/orders/${item.id}`);
          if (isDesktop) {
            return (
              <ListRow onPress={open}>
                <Cell flex={1} style={styles.mono}>{item.order_number}</Cell>
                <Cell flex={2}>{item.customers?.name ?? item.bill_to ?? "Walk-in"}</Cell>
                <Cell flex={1.2} style={styles.muted}>{date}</Cell>
                <Cell flex={1} align="right" style={listStyles.amount}>{formatCurrency(item.total)}</Cell>
                <View style={{ flex: 1.2 }}>{pill}</View>
              </ListRow>
            );
          }
          return (
            <ListRow onPress={open}>
              <View style={{ flex: 1, minWidth: 0 }}>
                <Text style={listStyles.primary} numberOfLines={1}>{item.customers?.name ?? item.bill_to ?? "Walk-in"}</Text>
                <Text style={listStyles.secondary}>
                  <Text style={styles.mono}>{item.order_number}</Text> · {date}
                </Text>
              </View>
              <View style={{ alignItems: "flex-end", gap: 4 }}>
                <Text style={listStyles.amount}>{formatCurrency(item.total)}</Text>
                {pill}
              </View>
            </ListRow>
          );
        }}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, padding: theme.spacing.lg, backgroundColor: theme.colors.background },
  centered: {
    flex: 1,
    justifyContent: "center",
    alignItems: "center",
    padding: theme.spacing.lg,
    backgroundColor: theme.colors.background,
  },
  headerRow: { flexDirection: "row", alignItems: "center", marginBottom: theme.spacing.md },
  search: {
    marginRight: theme.spacing.sm,
  },
  pendingBanner: {
    backgroundColor: theme.colors.secondary,
    borderRadius: theme.radius.md,
    padding: theme.spacing.md,
    marginBottom: theme.spacing.md,
  },
  pendingBannerText: { color: "#fff", fontWeight: "600", textAlign: "center", fontSize: 12 },
  card: {
    flexDirection: "row",
    justifyContent: "space-between",
    backgroundColor: theme.colors.surface,
    borderRadius: theme.radius.md,
    borderWidth: 1,
    borderColor: theme.colors.border,
    padding: theme.spacing.md,
    marginBottom: theme.spacing.sm,
  },
  orderNumber: { fontSize: 16, fontWeight: "600", color: theme.colors.text },
  customerName: { color: theme.colors.muted, marginTop: 2 },
  total: { color: theme.colors.text, fontWeight: "600", marginBottom: 4 },
  badge: { borderRadius: theme.radius.sm, paddingHorizontal: theme.spacing.sm, paddingVertical: 2 },
  badgeText: { color: "#fff", fontSize: 11, fontWeight: "600", textTransform: "capitalize" },
  mono: { fontFamily: monoFont, fontSize: 13 },
  muted: { color: theme.colors.muted },
  emptyText: { color: theme.colors.muted, marginBottom: theme.spacing.md },
});
