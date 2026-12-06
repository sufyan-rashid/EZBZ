import { useFocusEffect, useRouter } from "expo-router";
import { useCallback, useState } from "react";
import { FlatList, View } from "react-native";
import { Text } from "../../../../src/components/translated";
import { supabase } from "../../../../src/lib/supabase";
import { useBusiness } from "../../../../src/hooks/useBusiness";
import { can } from "../../../../src/lib/permissions";
import { formatCurrency } from "../../../../src/lib/currency";
import { theme } from "../../../../src/lib/theme";
import { formStyles } from "../../../../src/lib/formStyles";
import { Button } from "../../../../src/components/button";
import { SegmentedControl } from "../../../../src/components/segmented-control";
import { ListRow, StatusPill, listStyles } from "../../../../src/components/list-table";
import { monoFont } from "../../../../src/lib/fonts";

type Supplier = { id: string; name: string; phone: string | null; total_purchases: number; balance: number };
type Purchase = {
  id: string;
  purchase_number: string;
  total: number;
  amount_paid: number;
  created_at: string;
  status: string;
  kind?: string;
  due_date: string | null;
  suppliers: { name: string } | null;
};

const VIEWS = [
  { label: "Suppliers", value: "suppliers" },
  { label: "Purchases", value: "purchases" },
] as const;

export default function PurchasesHome() {
  const { business, permissions } = useBusiness();
  const router = useRouter();
  const canAdd = can(permissions, "purchases", "add");
  const [view, setView] = useState<"suppliers" | "purchases">("suppliers");
  const [suppliers, setSuppliers] = useState<Supplier[]>([]);
  const [purchases, setPurchases] = useState<Purchase[]>([]);
  const [dues, setDues] = useState<Record<string, number> | null>(null);

  const load = useCallback(async () => {
    if (!business) return;
    const [s, p, d] = await Promise.all([
      supabase.rpc("get_suppliers_with_balance", { p_business_id: business.id }),
      supabase
        .from("purchases")
        .select("id, purchase_number, total, amount_paid, status, kind, due_date, created_at, suppliers(name)")
        .eq("business_id", business.id)
        .order("created_at", { ascending: false })
        .limit(100),
      supabase.rpc("get_purchase_dues", { p_business_id: business.id }),
    ]);
    if (s.error) console.log("Suppliers:", s.error.message);
    if (p.error) console.log("Purchases:", p.error.message);
    setSuppliers((s.data as Supplier[] | null) ?? []);
    setPurchases((p.data as any) ?? []);
    // What is really still unpaid on each bill, after payments made on the
    // supplier's page (oldest bill first).
    const map: Record<string, number> = {};
    for (const row of (d.data as { purchase_id: string; due_left: number }[] | null) ?? []) map[row.purchase_id] = Number(row.due_left);
    setDues(d.error ? null : map);
  }, [business?.id]);

  useFocusEffect(
    useCallback(() => {
      load();
    }, [load]),
  );

  if (!can(permissions, "purchases", "view")) {
    return (
      <View style={formStyles.centered}>
        <Text style={formStyles.muted}>You don&apos;t have permission to view purchases.</Text>
      </View>
    );
  }

  const owed = suppliers.reduce((sum, s) => sum + Math.max(0, Number(s.balance)), 0);

  return (
    <View style={[formStyles.screen, { padding: theme.spacing.lg }]}>
      <View style={[formStyles.rowBetween, { marginBottom: theme.spacing.md }]}>
        <View>
          <Text style={formStyles.label}>You owe suppliers</Text>
          <Text style={formStyles.big}>{formatCurrency(owed)}</Text>
        </View>
        {canAdd && (
          <View style={{ flexDirection: "row", gap: 8 }}>
            <Button title="+ Supplier" size="sm" variant="outline" onPress={() => router.push("/(app)/more/purchases/supplier-new")} />
            <Button title="+ Purchase" size="sm" onPress={() => router.push("/(app)/more/purchases/new")} />
          </View>
        )}
      </View>

      <SegmentedControl options={VIEWS} value={view} onChange={setView} />

      {view === "suppliers" ? (
        <FlatList
          data={suppliers}
          keyExtractor={(s) => s.id}
          style={listStyles.card}
          ListEmptyComponent={
            <View style={listStyles.emptyBox}>
              <Text style={listStyles.emptyText}>No suppliers yet. Add the people you buy stock from.</Text>
            </View>
          }
          renderItem={({ item }) => (
            <ListRow onPress={() => router.push(`/(app)/more/purchases/supplier/${item.id}`)}>
              <View style={{ flex: 1, minWidth: 0 }}>
                <Text style={listStyles.primary} numberOfLines={1}>{item.name}</Text>
                <Text style={listStyles.secondary}>
                  {item.phone ? `${item.phone} · ` : ""}Bought {formatCurrency(item.total_purchases)}
                </Text>
              </View>
              {Number(item.balance) > 0 ? (
                <StatusPill tone="warning" label={`You owe ${formatCurrency(item.balance)}`} />
              ) : Number(item.balance) < 0 ? (
                <StatusPill tone="success" label={`Owes you ${formatCurrency(-item.balance)}`} />
              ) : (
                <StatusPill tone="muted" label="Settled" />
              )}
            </ListRow>
          )}
        />
      ) : (
        <FlatList
          data={purchases}
          keyExtractor={(p) => p.id}
          style={listStyles.card}
          ListEmptyComponent={
            <View style={listStyles.emptyBox}>
              <Text style={listStyles.emptyText}>No purchases yet.</Text>
            </View>
          }
          renderItem={({ item }) => {
            const due = dues && item.id in dues ? dues[item.id] : Number(item.total) - Number(item.amount_paid);
            return (
              <ListRow onPress={() => router.push({ pathname: "/(app)/more/purchases/[id]", params: { id: item.id } })}>
                <View style={{ flex: 1, minWidth: 0 }}>
                  <Text style={listStyles.primary} numberOfLines={1}>{item.suppliers?.name ?? "No supplier"}</Text>
                  <Text style={listStyles.secondary}>
                    <Text style={{ fontFamily: monoFont, fontSize: 12 }}>{item.kind === "opening_balance" ? "Old balance" : item.purchase_number}</Text> ·{" "}
                    {new Date(item.created_at).toLocaleDateString()}
                  </Text>
                </View>
                <View style={{ alignItems: "flex-end", gap: 4 }}>
                  <Text style={listStyles.amount}>{formatCurrency(item.total)}</Text>
                  {item.status === "cancelled" ? (
                    <StatusPill tone="muted" label="Cancelled" />
                  ) : (
                    due > 0 ? <StatusPill tone="warning" label={`Due ${formatCurrency(due)}`} /> : <StatusPill tone="success" label="Paid" />
                  )}
                  {item.status !== "cancelled" && due > 0 && item.due_date && (
                    <Text style={[listStyles.secondary, new Date(item.due_date) < new Date() && { color: theme.colors.error }]}>
                      {`Pay by ${new Date(item.due_date).toLocaleDateString()}`}
                    </Text>
                  )}
                </View>
              </ListRow>
            );
          }}
        />
      )}
    </View>
  );
}
