import { useCallback, useState } from "react";
import { View, Pressable, FlatList, StyleSheet } from "react-native";
import { Text, TextInput } from "../../../../src/components/translated";
import { useLocalSearchParams, useFocusEffect } from "expo-router";
import { supabase } from "../../../../src/lib/supabase";
import { fetchProductCosts } from "../../../../src/lib/productCosts";
import { showAlert } from "../../../../src/lib/alert";
import { useBusiness } from "../../../../src/hooks/useBusiness";
import { SegmentedControl } from "../../../../src/components/segmented-control";
import { Button } from "../../../../src/components/button";
import { formatQuantity, UnitType } from "../../../../src/lib/units";
import { can } from "../../../../src/lib/permissions";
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

const ADD_REASONS = ["Stock received", "Correction", "Other"];
const REMOVE_REASONS = ["Damaged", "Expired", "Lost / Stolen", "Correction", "Other"];
// Removals for these reasons are written off: their value at average cost is
// counted as a loss against profit (see adjust_stock / get_report).
const LOSS_REASONS = new Set(["Damaged", "Expired", "Lost / Stolen"]);
const toOptions = (list: string[]) => list.map((r) => ({ label: r, value: r }));

export default function AdjustStock() {
  const { productId } = useLocalSearchParams<{ productId: string }>();
  const { permissions } = useBusiness();
  const [productName, setProductName] = useState("");
  const [currentStock, setCurrentStock] = useState(0);
  const [unitType, setUnitType] = useState<UnitType>("each");
  const [unitLabel, setUnitLabel] = useState<string | null>(null);
  const [packSize, setPackSize] = useState<number | null>(null);
  const [amount, setAmount] = useState("");
  const [direction, setDirection] = useState<"add" | "remove">("add");
  const [reason, setReason] = useState(ADD_REASONS[0]);
  const [totalCost, setTotalCost] = useState("");
  const [currentCostPrice, setCurrentCostPrice] = useState<number | null>(null);
  const [transactions, setTransactions] = useState<Transaction[]>([]);
  const [loading, setLoading] = useState(false);

  const loadProduct = useCallback(async () => {
    const { data, error } = await supabase
      .from("products")
      .select("business_id, name, stock_quantity, unit_type, unit, pack_size")
      .eq("id", productId)
      .maybeSingle();
    if (error) console.log("Error fetching product:", error.message);
    if (data) {
      setProductName(data.name);
      setCurrentStock(data.stock_quantity);
      setUnitType((data.unit_type as UnitType) ?? "each");
      setUnitLabel(data.unit ?? null);
      setPackSize(data.pack_size ?? null);
      const costs = await fetchProductCosts(data.business_id, [productId as string]);
      setCurrentCostPrice(costs[productId as string] ?? 0);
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

  function changeDirection(next: "add" | "remove") {
    setDirection(next);
    setReason(next === "add" ? ADD_REASONS[0] : REMOVE_REASONS[0]);
  }

  const amountNum = parseFloat(amount);
  const isLoss = direction === "remove" && LOSS_REASONS.has(reason);
  const lossPreview =
    isLoss && amountNum > 0 && currentCostPrice != null ? amountNum * currentCostPrice : null;

  async function handleAdjust() {
    const num = parseFloat(amount);
    if (isNaN(num) || num <= 0) {
      showAlert("Invalid amount", "Enter a number greater than 0.");
      return;
    }
    let totalCostNum: number | null = null;
    if (direction === "add" && totalCost.trim()) {
      totalCostNum = parseFloat(totalCost);
      if (isNaN(totalCostNum) || totalCostNum < 0) {
        showAlert("Invalid cost", "Enter a valid total cost, or leave it blank to keep the current cost price.");
        return;
      }
    }
    const change = direction === "add" ? num : -num;
    setLoading(true);
    const { error } = await supabase.rpc("adjust_stock", {
      p_product_id: productId,
      p_quantity_change: change,
      p_reason: reason,
      p_total_cost: totalCostNum,
    });
    setLoading(false);
    if (error) {
      showAlert("Error", error.message);
      return;
    }
    setAmount("");
    setTotalCost("");
    loadProduct();
    loadTransactions();
  }

  if (!can(permissions, "inventory", "edit")) {
    return (
      <View style={styles.centered}>
        <Text style={{ color: theme.colors.muted }}>
          You don&apos;t have permission to adjust inventory.
        </Text>
      </View>
    );
  }

  return (
    <View style={styles.container}>
      <Text style={styles.title}>{productName}</Text>
      <Text style={styles.currentStock}>
        Current stock: {formatQuantity(currentStock, { unit_type: unitType, unit: unitLabel, pack_size: packSize, pack_price: null })}
        {currentCostPrice != null ? ` · Avg. cost Rs. ${currentCostPrice.toFixed(2)} / ${unitLabel ?? "unit"}` : ""}
      </Text>

      <View style={styles.adjustRow}>
        <Pressable
          style={[styles.dirButton, direction === "add" && styles.dirButtonActive]}
          onPress={() => changeDirection("add")}
        >
          <Text style={[styles.dirText, direction === "add" && styles.dirTextActive]}>+ Add</Text>
        </Pressable>
        <Pressable
          style={[styles.dirButton, direction === "remove" && styles.dirButtonActive]}
          onPress={() => changeDirection("remove")}
        >
          <Text style={[styles.dirText, direction === "remove" && styles.dirTextActive]}>− Remove</Text>
        </Pressable>
      </View>

      <TextInput
        style={styles.input}
        placeholder={unitType === "each" ? "Amount" : `Amount (${unitLabel ?? "units"})`}
        keyboardType="decimal-pad"
        value={amount}
        onChangeText={setAmount}
      />
      {unitType === "pack" && packSize ? (
        <Text style={styles.hint}>
          Enter total individual {unitLabel ?? "unit"}s — e.g. one pack = {packSize}.
        </Text>
      ) : null}

      {direction === "add" && (
        <>
          <TextInput
            style={styles.input}
            placeholder="Total cost for this stock (Rs., optional)"
            keyboardType="decimal-pad"
            value={totalCost}
            onChangeText={setTotalCost}
          />
          <Text style={styles.hint}>
            What you paid in total for this batch — e.g. 5 packs at Rs. 150 each = 750. Leave blank
            to keep the current cost price. We&apos;ll blend it with what&apos;s already in stock to
            keep your profit numbers accurate.
          </Text>
        </>
      )}

      <SegmentedControl
        options={toOptions(direction === "add" ? ADD_REASONS : REMOVE_REASONS)}
        value={reason}
        onChange={setReason}
      />

      {isLoss && (
        <Text style={styles.lossHint}>
          {lossPreview != null
            ? `Recorded as a loss of Rs. ${lossPreview.toFixed(2)} (at avg. cost) and deducted from profit.`
            : "Recorded as a loss at the average cost price and deducted from profit."}
        </Text>
      )}

      <Button
        title={loading ? "Saving..." : "Save Adjustment"}
        onPress={handleAdjust}
        loading={loading}
        style={{ marginBottom: theme.spacing.lg }}
      />

      <Text style={styles.historyTitle}>Recent History</Text>
      <FlatList
        data={transactions}
        keyExtractor={(item) => item.id}
        ListEmptyComponent={<Text style={styles.empty}>No adjustments yet.</Text>}
        renderItem={({ item }) => (
          <View style={styles.historyRow}>
            <Text style={styles.historyText}>
              {item.quantity > 0 ? "+" : ""}
              {item.quantity} ({formatQuantity(item.previous_quantity, { unit_type: unitType, unit: unitLabel, pack_size: packSize, pack_price: null })}
              {" → "}
              {formatQuantity(item.new_quantity, { unit_type: unitType, unit: unitLabel, pack_size: packSize, pack_price: null })})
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
  adjustRow: { flexDirection: "row", marginBottom: theme.spacing.md },
  dirButton: {
    flex: 1,
    borderWidth: 1,
    borderColor: theme.colors.border,
    borderRadius: theme.radius.md,
    padding: theme.spacing.md,
    alignItems: "center",
    marginRight: theme.spacing.sm,
    backgroundColor: theme.colors.surface,
  },
  dirButtonActive: { backgroundColor: theme.colors.primary, borderColor: theme.colors.primary },
  dirText: { color: theme.colors.text, fontWeight: "600" },
  dirTextActive: { color: "#fff" },
  input: {
    borderWidth: 1,
    borderColor: theme.colors.border,
    borderRadius: theme.radius.md,
    padding: theme.spacing.md,
    marginBottom: theme.spacing.md,
    backgroundColor: theme.colors.surface,
  },
  pickerWrapper: {
    borderWidth: 1,
    borderColor: theme.colors.border,
    borderRadius: theme.radius.md,
    marginBottom: theme.spacing.md,
    backgroundColor: theme.colors.surface,
  },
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
