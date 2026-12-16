import { useCallback, useState } from "react";
import { View, FlatList, Pressable, StyleSheet } from "react-native";
import { Text } from "../../../src/components/translated";
import { useFocusEffect, useRouter } from "expo-router";
import { supabase } from "../../../src/lib/supabase";
import { useBusiness } from "../../../src/hooks/useBusiness";
import { useOfflineSync } from "../../../src/hooks/useOfflineSync";
import { SearchInput } from "../../../src/components/search-input";
import { Button } from "../../../src/components/button";
import { can } from "../../../src/lib/permissions";
import { formatCurrency } from "../../../src/lib/currency";
import { theme } from "../../../src/lib/theme";
import { useIsDesktop } from "../../../src/hooks/useIsDesktop";
import { Cell, ListHeader, ListRow, StatusPill, listStyles, type Column } from "../../../src/components/list-table";

const COLUMNS: Column[] = [
  { label: "Customer", flex: 2.5 },
  { label: "Phone", flex: 1.5 },
  { label: "Purchases", flex: 1.2, align: "right" },
  { label: "Paid", flex: 1.2, align: "right" },
  { label: "Udhaar", flex: 1.4, align: "right" },
];

type Customer = {
  id: string;
  name: string;
  phone: string | null;
  total_purchases: number;
  total_paid: number;
  total_due: number;
  advance?: number;
};

export default function CustomersList() {
  const { business, permissions } = useBusiness();
  const { pendingCustomerCount, pendingPaymentCount } = useOfflineSync();
  const router = useRouter();
  const isDesktop = useIsDesktop();
  const canAdd = can(permissions, "customers", "add");
  const [customers, setCustomers] = useState<Customer[]>([]);
  const [loaded, setLoaded] = useState(false);
  const [search, setSearch] = useState("");

  const load = useCallback(async () => {
    if (!business) return;
    const { data, error } = await supabase.rpc("get_customers_with_balance", {
      p_business_id: business.id,
    });
    if (error) console.log("Error fetching customers:", error.message);
    setCustomers(data ?? []);
    setLoaded(true);
  }, [business?.id]);

  useFocusEffect(
    useCallback(() => {
      load();
    }, [load]),
  );

  const filtered = customers.filter((c) => {
    const q = search.trim().toLowerCase();
    if (!q) return true;
    return c.name.toLowerCase().includes(q) || (c.phone ?? "").toLowerCase().includes(q);
  });

  if (!can(permissions, "customers", "view")) {
    return (
      <View style={styles.centered}>
        <Text style={{ color: theme.colors.muted }}>
          You don&apos;t have permission to view customers.
        </Text>
      </View>
    );
  }

  return (
    <View style={styles.container}>
      <View style={styles.headerRow}>
        <SearchInput style={styles.search} placeholder="Search name or phone..." value={search} onChangeText={setSearch} />
        <Button
          title="Reminders"
          size="sm"
          variant="outline"
          onPress={() => router.push("/(app)/customers/reminders", { withAnchor: true })}
          style={{ marginRight: theme.spacing.sm }}
        />
        {canAdd && <Button title="+ Add" size="sm" onPress={() => router.push("/(app)/customers/new")} />}
      </View>
      {pendingCustomerCount + pendingPaymentCount > 0 && (
        <Pressable style={styles.pendingBanner} onPress={() => router.push("/(app)/more/pending-sync", { withAnchor: true })}>
          <Text style={styles.pendingBannerText}>
            {pendingCustomerCount > 0
              ? `${pendingCustomerCount} new customer${pendingCustomerCount === 1 ? "" : "s"}`
              : ""}
            {pendingCustomerCount > 0 && pendingPaymentCount > 0 ? " and " : ""}
            {pendingPaymentCount > 0
              ? `${pendingPaymentCount} payment${pendingPaymentCount === 1 ? "" : "s"}`
              : ""}{" "}
            waiting to sync — tap to review
          </Text>
        </Pressable>
      )}
      <FlatList
        refreshing={false}
        onRefresh={load}
        data={filtered}
        keyExtractor={(item) => item.id}
        style={listStyles.card}
        // Room under the last row so the floating New sale button never covers it.
        contentContainerStyle={isDesktop ? undefined : { paddingBottom: 80 }}
        ListHeaderComponent={isDesktop && filtered.length > 0 ? <ListHeader columns={COLUMNS} /> : null}
        ListEmptyComponent={
          !loaded ? (
            <View style={listStyles.emptyBox}>
              <Text style={listStyles.emptyText}>Loading…</Text>
            </View>
          ) : customers.length > 0 ? (
            <View style={listStyles.emptyBox}>
              <Text style={listStyles.emptyText}>No customers match your search.</Text>
            </View>
          ) : (
            <View style={listStyles.emptyBox}>
              <Text style={listStyles.emptyText}>No customers yet.</Text>
              {canAdd && <Button title="Add Customer" onPress={() => router.push("/(app)/customers/new")} />}
            </View>
          )
        }
        renderItem={({ item }) => {
          const open = () => router.push(`/(app)/customers/${item.id}`);
          const status =
            item.total_due > 0 ? (
              <StatusPill tone="warning" label={`Due ${formatCurrency(item.total_due)}`} />
            ) : Number(item.advance ?? 0) > 0 ? (
              <StatusPill tone="success" label={`Advance ${formatCurrency(Number(item.advance))}`} />
            ) : (
              <StatusPill tone="muted" label="Settled" />
            );
          if (isDesktop) {
            return (
              <ListRow onPress={open}>
                <Cell flex={2.5} style={listStyles.primary}>{item.name}</Cell>
                <Cell flex={1.5} style={{ color: theme.colors.muted }}>{item.phone ?? ""}</Cell>
                <Cell flex={1.2} align="right" style={listStyles.amount}>{formatCurrency(item.total_purchases)}</Cell>
                <Cell flex={1.2} align="right" style={listStyles.amount}>{formatCurrency(item.total_paid)}</Cell>
                <View style={{ flex: 1.4 }}>{status}</View>
              </ListRow>
            );
          }
          return (
            <ListRow onPress={open}>
              <View style={{ flex: 1, minWidth: 0 }}>
                <Text style={listStyles.primary} numberOfLines={1}>{item.name}</Text>
                {item.phone ? <Text style={listStyles.secondary}>{item.phone}</Text> : null}
              </View>
              {status}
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
    alignItems: "center",
    justifyContent: "space-between",
    backgroundColor: theme.colors.surface,
    borderRadius: theme.radius.md,
    borderWidth: 1,
    borderColor: theme.colors.border,
    padding: theme.spacing.md,
    marginBottom: theme.spacing.sm,
  },
  name: { fontSize: 16, fontWeight: "600", color: theme.colors.text },
  detail: { color: theme.colors.muted, marginTop: 2 },
  due: { color: theme.colors.warning, fontWeight: "700" },
  settled: { color: theme.colors.muted, fontSize: 12 },
  empty: { alignItems: "center", marginTop: theme.spacing.xl },
  emptyText: { color: theme.colors.muted, marginBottom: theme.spacing.md },
});
