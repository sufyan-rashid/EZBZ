import { useLocalSearchParams, useRouter } from "expo-router";
import { useEffect, useState } from "react";
import { Pressable, ScrollView, StyleSheet, View } from "react-native";
import { Text, TextInput } from "../../../../src/components/translated";
import { supabase } from "../../../../src/lib/supabase";
import { fetchAll } from "../../../../src/lib/fetchAll";
import { showAlert } from "../../../../src/lib/alert";
import { useBusiness } from "../../../../src/hooks/useBusiness";
import { useSubscription } from "../../../../src/hooks/useSubscription";
import { can } from "../../../../src/lib/permissions";
import { formatCurrency } from "../../../../src/lib/currency";
import { fetchProductCosts } from "../../../../src/lib/productCosts";
import { formatQuantity, UnitType } from "../../../../src/lib/units";
import { formStyles } from "../../../../src/lib/formStyles";
import { theme } from "../../../../src/lib/theme";
import { daysLeft, formatExpiry, type BatchRow } from "../../../../src/lib/expiry";
import { Button } from "../../../../src/components/button";
import { SearchInput } from "../../../../src/components/search-input";

type Product = { id: string; name: string; unit_type: UnitType; unit: string | null; pack_size: number | null; pack_price: number | null; stock_quantity: number };
type Supplier = { id: string; name: string };
// Pack items: qty is whole packs plus loose units, and cost is for a full pack.
// batchId: the batch going back; null lets the earliest expiry go first.
type Line = { product: Product; qty: string; loose: string; cost: string; batches: BatchRow[]; batchId: string | null };

function packSize(p: Product) {
  return p.unit_type === "pack" && Number(p.pack_size) > 0 ? Number(p.pack_size) : 1;
}
// The line in single units, as the server stores it.
function units(l: Line) {
  const size = packSize(l.product);
  const qty = (parseFloat(l.qty) || 0) * size + (size > 1 ? parseFloat(l.loose) || 0 : 0);
  return { qty, cost: (parseFloat(l.cost) || 0) / size };
}

// Damaged, wrong or expired stock going back to the supplier: stock goes out
// and what you owe them goes down.
export default function ReturnToSupplier() {
  const params = useLocalSearchParams<{ supplier?: string }>();
  const { business, permissions } = useBusiness();
  // Without the Stock module stock isn't counted, so it isn't mentioned.
  const stockOn = useSubscription().hasModule("stock");
  const router = useRouter();
  const [suppliers, setSuppliers] = useState<Supplier[]>([]);
  const [supplierId, setSupplierId] = useState<string | null>(params.supplier ?? null);
  const [products, setProducts] = useState<Product[]>([]);
  const [costs, setCosts] = useState<Record<string, number>>({});
  const [search, setSearch] = useState("");
  const [lines, setLines] = useState<Line[]>([]);
  const [notes, setNotes] = useState("");
  const [saving, setSaving] = useState(false);
  // Batches belong to counted stock.
  const trackExpiry = !!business?.track_expiry && stockOn;

  useEffect(() => {
    if (!business) return;
    fetchAll<Product>(() => {
      const q = supabase
        .from("products")
        .select("id, name, unit_type, unit, pack_size, pack_price, stock_quantity")
        .eq("business_id", business.id)
        .eq("is_active", true);
      // Without counted stock any product can go back to the supplier.
      return stockOn ? q.gt("stock_quantity", 0) : q;
    }).then(({ data }) => setProducts(data ?? []));
    supabase
      .from("suppliers")
      .select("id, name")
      .eq("business_id", business.id)
      .order("name")
      .then(({ data }) => setSuppliers((data as Supplier[] | null) ?? []));
    fetchProductCosts(business.id).then(setCosts);
  }, [business?.id, stockOn]);

  const matches = search.trim()
    ? products.filter((p) => p.name.toLowerCase().includes(search.toLowerCase()) && !lines.some((l) => l.product.id === p.id)).slice(0, 8)
    : [];
  const total = lines.reduce((s, l) => s + units(l).qty * units(l).cost, 0);
  const chosenSupplier = suppliers.find((s) => s.id === supplierId);

  function updateLine(id: string, patch: Partial<Line>) {
    setLines((prev) => prev.map((x) => (x.product.id === id ? { ...x, ...patch } : x)));
  }

  async function addLine(p: Product) {
    const c = costs[p.id];
    const cost = c != null ? String(Math.round(c * packSize(p) * 100) / 100) : "";
    setLines((prev) => [...prev, { product: p, qty: "1", loose: "", cost, batches: [], batchId: null }]);
    setSearch("");
    if (trackExpiry && business) {
      const { data } = await supabase.rpc("get_batch_stock", { p_business_id: business.id, p_product_id: p.id });
      const live = ((data as BatchRow[] | null) ?? []).filter((b) => Number(b.remaining) > 0);
      updateLine(p.id, { batches: live });
    }
  }

  async function save() {
    if (!business) return;
    if (!supplierId) return showAlert("Supplier", "Choose the supplier you are returning to.");
    if (lines.length === 0) return showAlert("No products", "Add at least one product to return.");
    for (const l of lines) {
      const q = units(l).qty;
      if (!(q > 0)) return showAlert("Quantity", `Enter the quantity of ${l.product.name}.`);
      if (packSize(l.product) > 1 && q !== Math.floor(q))
        return showAlert("Quantity", `${l.product.name} is counted in whole packs and pieces.`);
      if (stockOn && q > l.product.stock_quantity) return showAlert("Quantity", `Only ${formatQuantity(l.product.stock_quantity, l.product)} of ${l.product.name} is in stock.`);
      const batch = l.batches.find((b) => b.id === l.batchId);
      if (batch && q > Number(batch.remaining))
        return showAlert("Quantity", `Only ${formatQuantity(Number(batch.remaining), l.product)} of ${l.product.name} is left in that batch.`);
      if (l.cost.trim() === "" || !(parseFloat(l.cost) >= 0)) return showAlert("Cost", `Enter the cost of ${l.product.name}.`);
    }
    setSaving(true);
    const { error } = await supabase.rpc("create_purchase_return", {
      p_business_id: business.id,
      p_supplier_id: supplierId,
      p_items: lines.map((l) => ({
        product_id: l.product.id,
        quantity: units(l).qty,
        unit_cost: units(l).cost,
        ...(l.batchId ? { batch_id: l.batchId } : {}),
      })),
      p_notes: notes.trim() || null,
    });
    setSaving(false);
    if (error) return showAlert("Error", error.message);
    showAlert("Returned", `${formatCurrency(total)} taken off what you owe this supplier.`);
    router.back();
  }

  if (!can(permissions, "purchases", "add")) {
    return (
      <View style={formStyles.centered}>
        <Text style={formStyles.muted}>You don&apos;t have permission to return stock to suppliers.</Text>
      </View>
    );
  }

  return (
    <ScrollView contentContainerStyle={formStyles.container} keyboardShouldPersistTaps="handled">
      {/* Opened from a supplier's page the supplier is already set; from the
          expiry list it is chosen here. */}
      {!params.supplier && (
        <View style={{ marginBottom: theme.spacing.md }}>
          <Text style={formStyles.label}>Returning to</Text>
          {suppliers.length === 0 ? (
            <Text style={formStyles.muted}>Add the supplier first: More → Purchases & Suppliers → + Supplier.</Text>
          ) : (
            <View style={styles.chips}>
              {suppliers.map((s) => (
                <Pressable key={s.id} onPress={() => setSupplierId(s.id)} style={[styles.chip, supplierId === s.id && styles.chipOn]}>
                  <Text style={[styles.chipText, supplierId === s.id && styles.chipTextOn]}>{s.name}</Text>
                </Pressable>
              ))}
            </View>
          )}
        </View>
      )}
      {params.supplier && chosenSupplier && (
        <View style={{ flexDirection: "row", gap: 6, marginBottom: 8 }}>
          <Text style={formStyles.label}>Returning to</Text>
          <Text style={[formStyles.label, { color: theme.colors.text, fontWeight: "600" }]}>{chosenSupplier.name}</Text>
        </View>
      )}

      <SearchInput placeholder="Search products..." value={search} onChangeText={setSearch} />
      {matches.length > 0 && (
        <View style={styles.results}>
          {matches.map((p) => (
            <Pressable key={p.id} style={styles.result} onPress={() => addLine(p)}>
              <Text>{stockOn ? `${p.name} (${formatQuantity(p.stock_quantity, p)} in stock)` : p.name}</Text>
            </Pressable>
          ))}
        </View>
      )}
      {lines.map((l) => (
        <View key={l.product.id} style={[formStyles.card, { marginTop: theme.spacing.sm }]}>
          <View style={formStyles.rowBetween}>
            <Text style={{ fontWeight: "500", color: theme.colors.text }}>{l.product.name}</Text>
            <Pressable onPress={() => setLines((prev) => prev.filter((x) => x.product.id !== l.product.id))} hitSlop={8}>
              <Text style={{ color: theme.colors.error }}>Remove</Text>
            </Pressable>
          </View>

          {l.batches.length > 0 && (
            <View style={{ marginTop: 8 }}>
              <Text style={formStyles.label}>Which batch?</Text>
              <View style={styles.chips}>
                <Pressable onPress={() => updateLine(l.product.id, { batchId: null })} style={[styles.chip, l.batchId === null && styles.chipOn]}>
                  <Text style={[styles.chipText, l.batchId === null && styles.chipTextOn]}>Earliest expiry first</Text>
                </Pressable>
                {l.batches.map((b) => {
                  const on = l.batchId === b.id;
                  const expired = daysLeft(b.expiry_date) < 0;
                  return (
                    <Pressable key={b.id} onPress={() => updateLine(l.product.id, { batchId: b.id })} style={[styles.chip, on && styles.chipOn]}>
                      <Text style={[styles.chipText, on && styles.chipTextOn, !on && expired && { color: theme.colors.error }]}>
                        {`${formatExpiry(b.expiry_date)}${b.batch_no ? ` · ${b.batch_no}` : ""} · ${formatQuantity(Number(b.remaining), l.product)}`}
                      </Text>
                    </Pressable>
                  );
                })}
              </View>
            </View>
          )}

          <View style={{ flexDirection: "row", gap: 12, marginTop: 8 }}>
            <View style={{ flex: 1 }}>
              <Text style={formStyles.label}>{packSize(l.product) > 1 ? "Packs" : "Quantity"}</Text>
              <TextInput style={formStyles.input} keyboardType="decimal-pad" value={l.qty} onChangeText={(v) => updateLine(l.product.id, { qty: v })} />
            </View>
            {packSize(l.product) > 1 && (
              <View style={{ flex: 1 }}>
                <Text style={formStyles.label}>{`Loose ${l.product.unit || "units"}`}</Text>
                <TextInput
                  style={formStyles.input}
                  keyboardType="number-pad"
                  placeholder="0"
                  value={l.loose}
                  onChangeText={(v) => updateLine(l.product.id, { loose: v })}
                />
              </View>
            )}
            <View style={{ flex: 1 }}>
              <Text style={formStyles.label}>{packSize(l.product) > 1 ? "Cost per pack (Rs.)" : "Cost per unit (Rs.)"}</Text>
              <TextInput style={formStyles.input} keyboardType="decimal-pad" value={l.cost} onChangeText={(v) => updateLine(l.product.id, { cost: v })} />
            </View>
          </View>
        </View>
      ))}
      <View style={[formStyles.card, formStyles.rowBetween, { marginTop: theme.spacing.md }]}>
        <Text style={formStyles.muted}>Taken off what you owe</Text>
        <Text style={formStyles.big}>{formatCurrency(total)}</Text>
      </View>
      <TextInput
        style={[formStyles.input, { height: 70 }]}
        placeholder="Notes (optional)"
        multiline
        value={notes}
        onChangeText={setNotes}
      />
      <Button title={saving ? "Saving..." : "Return to supplier"} onPress={save} loading={saving} />
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  results: { backgroundColor: theme.colors.surface, borderWidth: 1, borderColor: theme.colors.border, borderRadius: 10, marginTop: 4 },
  result: { padding: theme.spacing.md, borderBottomWidth: 1, borderBottomColor: theme.colors.raised },
  chips: { flexDirection: "row", flexWrap: "wrap", gap: 8, marginTop: 4 },
  chip: {
    borderWidth: 1,
    borderColor: theme.colors.border,
    borderRadius: 999,
    paddingVertical: 6,
    paddingHorizontal: 12,
    backgroundColor: theme.colors.surface,
  },
  chipOn: { backgroundColor: theme.colors.primary, borderColor: theme.colors.primary },
  chipText: { color: theme.colors.text, fontSize: 13 },
  chipTextOn: { color: "#fff", fontWeight: "600" },
});
