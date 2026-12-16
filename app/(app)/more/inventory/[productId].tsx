import { useCallback, useState } from "react";
import { View, FlatList, StyleSheet } from "react-native";
import { Text, TextInput } from "../../../../src/components/translated";
import { useLocalSearchParams, useFocusEffect, useRouter } from "expo-router";
import { supabase } from "../../../../src/lib/supabase";
import { fetchProductCosts } from "../../../../src/lib/productCosts";
import { showAlert } from "../../../../src/lib/alert";
import { useBusiness } from "../../../../src/hooks/useBusiness";
import { SegmentedControl } from "../../../../src/components/segmented-control";
import { Button } from "../../../../src/components/button";
import { formatQuantity, UnitType } from "../../../../src/lib/units";
import { can } from "../../../../src/lib/permissions";
import { formatCurrency } from "../../../../src/lib/currency";
import { theme } from "../../../../src/lib/theme";

type Transaction = {
  id: string;
  type: string;
  quantity: number;
  previous_quantity: number;
  new_quantity: number;
  reason: string | null;
  created_at: string;
  unit_cost: number | null;
};

// New stock comes in through a purchase. Here the shopkeeper only says how
// many are really on the shelf, and why the number is different.
const LESS_REASONS = ["Damaged", "Expired", "Lost / Stolen", "Count short", "Supplier gave less", "Entry mistake"];
const MORE_REASONS = ["Found extra", "Entry mistake"];
// Written off at average cost and taken off profit (see adjust_stock / get_report).
const LOSS_REASONS = new Set(["Damaged", "Expired", "Lost / Stolen", "Count short"]);
const toOptions = (list: string[]) => list.map((r) => ({ label: r, value: r }));

export default function StockCount() {
  const { productId } = useLocalSearchParams<{ productId: string }>();
  const { permissions } = useBusiness();
  const router = useRouter();
  const [productName, setProductName] = useState("");
  const [currentStock, setCurrentStock] = useState(0);
  const [unitType, setUnitType] = useState<UnitType>("each");
  const [unitLabel, setUnitLabel] = useState<string | null>(null);
  const [packSize, setPackSize] = useState<number | null>(null);
  const [counted, setCounted] = useState("");
  // Pack items are counted as full packs plus loose units.
  const [loose, setLoose] = useState("");
  const [reason, setReason] = useState("");
  const [cost, setCost] = useState<number | null>(null);
  const [transactions, setTransactions] = useState<Transaction[]>([]);
  const [loading, setLoading] = useState(false);

  const fmt = (n: number) => formatQuantity(n, { unit_type: unitType, unit: unitLabel, pack_size: packSize, pack_price: null });

  const loadProduct = useCallback(async () => {
    const { data, error } = await supabase
      .from("products")
      .select("business_id, name, stock_quantity, unit_type, unit, pack_size")
      .eq("id", productId)
      .maybeSingle();
    if (error) console.log("Error fetching product:", error.message);
    if (data) {
      setProductName(data.name);
      setCurrentStock(Number(data.stock_quantity));
      setUnitType((data.unit_type as UnitType) ?? "each");
      setUnitLabel(data.unit ?? null);
      setPackSize(data.pack_size ?? null);
      const costs = await fetchProductCosts(data.business_id, [productId as string]);
      setCost(costs[productId as string] ?? 0);
    }
  }, [productId]);

  const loadTransactions = useCallback(async () => {
    const { data, error } = await supabase
      .from("inventory_transactions")
      .select("id, type, quantity, previous_quantity, new_quantity, reason, created_at, unit_cost")
      .eq("product_id", productId)
      .order("created_at", { ascending: false })
      .limit(20);
    if (error) console.log("Error fetching inventory transactions:", error.message);
    setTransactions(data ?? []);
  }, [productId]);

  useFocusEffect(
    useCallback(() => {
      loadProduct();
      loadTransactions();
    }, [loadProduct, loadTransactions]),
  );

  // Pack items: show what a full pack costs, with the single-unit cost after it.
  const costText = (c: number) => {
    const per = unitLabel ?? "unit";
    if (unitType === "pack" && packSize)
      return `${formatCurrency(Math.round(c * packSize * 100) / 100)} per pack (${formatCurrency(Math.round(c * 100) / 100)} per ${per})`;
    return `${formatCurrency(Math.round(c * 100) / 100)} per ${unitType === "each" ? "piece" : per}`;
  };

  const byPack = unitType === "pack" && !!packSize && packSize > 1;
  const countedNum =
    counted.trim() === "" && (!byPack || loose.trim() === "")
      ? NaN
      : byPack
        ? (parseFloat(counted) || 0) * packSize! + (parseFloat(loose) || 0)
        : parseFloat(counted);
  const diff = isNaN(countedNum) ? 0 : countedNum - currentStock;
  const reasons = diff < 0 ? LESS_REASONS : diff > 0 ? MORE_REASONS : [];
  const chosen = reasons.includes(reason) ? reason : "";
  const loss = diff < 0 && LOSS_REASONS.has(chosen) && cost != null ? -diff * cost : null;
  const newCost = diff > 0 && chosen === "Found extra" && cost != null && currentStock > 0 ? (currentStock * cost) / countedNum : null;

  async function save() {
    if (isNaN(countedNum) || countedNum < 0) {
      showAlert("Invalid amount", "Enter how many are on the shelf.");
      return;
    }
    if (diff === 0) {
      showAlert("Stock is correct", "The count matches the stock. Nothing to change.");
      return;
    }
    if (!chosen) {
      showAlert("Reason", "Choose why the count is different.");
      return;
    }
    if (chosen === "Supplier gave less") {
      showAlert(
        "Return it to the supplier",
        "If the supplier sent fewer than the bill says, enter the missing amount as a return. Their bill goes down and so does the stock.",
      );
      router.push("/(app)/more/purchases/supplier-return");
      return;
    }
    setLoading(true);
    const { error } = await supabase.rpc("set_stock_count", {
      p_product_id: productId,
      p_counted: countedNum,
      p_reason: chosen,
    });
    setLoading(false);
    if (error) {
      showAlert("Error", error.message);
      return;
    }
    setCounted("");
    setLoose("");
    setReason("");
    loadProduct();
    loadTransactions();
  }

  if (!can(permissions, "inventory", "edit")) {
    return (
      <View style={styles.centered}>
        <Text style={{ color: theme.colors.muted }}>You don&apos;t have permission to adjust inventory.</Text>
      </View>
    );
  }

  return (
    <View style={styles.container}>
      <Text style={styles.title}>{productName}</Text>
      <Text style={styles.currentStock}>
        In the app: {fmt(currentStock)}
        {cost != null ? ` · Avg. cost ${costText(cost)}` : ""}
      </Text>

      <Text style={styles.label}>How many are on the shelf?</Text>
      {byPack ? (
        <>
          <View style={{ flexDirection: "row", gap: 12 }}>
            <TextInput
              style={[styles.input, { flex: 1 }]}
              placeholder="Full packs"
              keyboardType="number-pad"
              value={counted}
              onChangeText={setCounted}
            />
            <TextInput
              style={[styles.input, { flex: 1 }]}
              placeholder={`Loose ${unitLabel ?? "units"}`}
              keyboardType="number-pad"
              value={loose}
              onChangeText={setLoose}
            />
          </View>
          <Text style={styles.hint}>{`One pack = ${packSize} ${unitLabel ?? "units"}.`}</Text>
        </>
      ) : (
        <TextInput
          style={styles.input}
          placeholder={unitType === "each" ? "Count" : `Count (${unitLabel ?? "units"})`}
          keyboardType="decimal-pad"
          value={counted}
          onChangeText={setCounted}
        />
      )}
      <Text style={styles.hint}>New stock you bought goes in through Purchases, so its cost is right.</Text>

      {diff !== 0 && (
        <>
          <Text style={[styles.diff, { color: diff < 0 ? theme.colors.error : theme.colors.success }]}>
            {diff < 0 ? `${fmt(-diff)} less than the app` : `${fmt(diff)} more than the app`}
          </Text>
          <Text style={styles.label}>Why?</Text>
          <SegmentedControl options={toOptions(reasons)} value={chosen} onChange={setReason} />
          {loss != null && (
            <Text style={styles.lossHint}>{`Recorded as a loss of Rs. ${loss.toFixed(2)} and taken off profit.`}</Text>
          )}
          {chosen === "Entry mistake" && (
            <Text style={styles.hint}>Only the number is fixed. No loss is recorded.</Text>
          )}
          {newCost != null && (
            <Text style={styles.hint}>{`Nothing more was paid, so the cost becomes ${costText(newCost)}.`}</Text>
          )}
        </>
      )}

      <Button
        title={chosen === "Supplier gave less" ? "Return to supplier" : "Save count"}
        onPress={save}
        loading={loading}
        style={{ marginBottom: theme.spacing.lg, marginTop: theme.spacing.sm }}
      />

      <Text style={styles.historyTitle}>Recent History</Text>
      <FlatList
        data={transactions}
        keyExtractor={(item) => item.id}
        ListEmptyComponent={<Text style={styles.empty}>No adjustments yet.</Text>}
        renderItem={({ item }) => (
          <View style={styles.historyRow}>
            <Text style={styles.historyText}>
              {item.quantity > 0 ? "+" : "-"}
              {fmt(Math.abs(Number(item.quantity)))} ({fmt(item.previous_quantity)}
              {" → "}
              {fmt(item.new_quantity)})
            </Text>
            <Text style={styles.historyReason}>{item.reason ?? item.type}</Text>
            {item.type === "loss" && item.unit_cost != null && (
              <Text style={styles.historyLoss}>
                Loss: Rs. {(Math.abs(Number(item.quantity)) * Number(item.unit_cost)).toFixed(2)}
              </Text>
            )}
            <Text style={styles.historyDate}>{new Date(item.created_at).toLocaleDateString()}</Text>
          </View>
        )}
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
  title: { fontSize: 20, fontWeight: "700", color: theme.colors.text },
  currentStock: { color: theme.colors.muted, marginBottom: theme.spacing.lg },
  label: { color: theme.colors.text, fontWeight: "600", marginBottom: theme.spacing.sm },
  input: {
    borderWidth: 1,
    borderColor: theme.colors.border,
    borderRadius: theme.radius.md,
    padding: theme.spacing.md,
    marginBottom: theme.spacing.md,
    backgroundColor: theme.colors.surface,
    fontSize: 18,
  },
  diff: { fontSize: 16, fontWeight: "700", marginBottom: theme.spacing.md },
  hint: { color: theme.colors.muted, fontSize: 12, marginTop: -theme.spacing.sm, marginBottom: theme.spacing.md },
  historyTitle: { fontSize: 16, fontWeight: "700", color: theme.colors.text, marginBottom: theme.spacing.sm },
  historyRow: { paddingVertical: theme.spacing.sm, borderBottomWidth: 1, borderBottomColor: theme.colors.border },
  historyText: { color: theme.colors.text, fontWeight: "600" },
  historyReason: { color: theme.colors.muted, fontSize: 12 },
  historyLoss: { color: theme.colors.error, fontSize: 12, fontWeight: "600" },
  lossHint: { color: theme.colors.error, fontSize: 12, marginBottom: theme.spacing.md },
  historyDate: { color: theme.colors.muted, fontSize: 11, marginTop: 2 },
  empty: { color: theme.colors.muted, textAlign: "center", marginTop: theme.spacing.lg },
});
