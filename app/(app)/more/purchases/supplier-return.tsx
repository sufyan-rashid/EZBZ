import { useLocalSearchParams, useRouter } from "expo-router";
import { useEffect, useState } from "react";
import { Pressable, ScrollView, StyleSheet, View } from "react-native";
import { Text, TextInput } from "../../../../src/components/translated";
import { supabase } from "../../../../src/lib/supabase";
import { showAlert } from "../../../../src/lib/alert";
import { useBusiness } from "../../../../src/hooks/useBusiness";
import { can } from "../../../../src/lib/permissions";
import { formatCurrency } from "../../../../src/lib/currency";
import { fetchProductCosts } from "../../../../src/lib/productCosts";
import { formatQuantity, UnitType } from "../../../../src/lib/units";
import { formStyles } from "../../../../src/lib/formStyles";
import { theme } from "../../../../src/lib/theme";
import { Button } from "../../../../src/components/button";
import { SearchInput } from "../../../../src/components/search-input";

type Product = { id: string; name: string; unit_type: UnitType; unit: string | null; pack_size: number | null; pack_price: number | null; stock_quantity: number };
// Pack items: qty is whole packs plus loose units, and cost is for a full pack.
type Line = { product: Product; qty: string; loose: string; cost: string };

function packSize(p: Product) {
  return p.unit_type === "pack" && Number(p.pack_size) > 0 ? Number(p.pack_size) : 1;
}
// The line in single units, as the server stores it.
function units(l: Line) {
  const size = packSize(l.product);
  const qty = (parseFloat(l.qty) || 0) * size + (size > 1 ? parseFloat(l.loose) || 0 : 0);
  return { qty, cost: (parseFloat(l.cost) || 0) / size };
}

// Damaged or wrong stock going back to the supplier: stock goes out and what
// you owe them goes down.
export default function ReturnToSupplier() {
  const { supplier } = useLocalSearchParams<{ supplier: string }>();
  const { business, permissions } = useBusiness();
  const router = useRouter();
  const [products, setProducts] = useState<Product[]>([]);
  const [costs, setCosts] = useState<Record<string, number>>({});
  const [search, setSearch] = useState("");
  const [lines, setLines] = useState<Line[]>([]);
  const [notes, setNotes] = useState("");
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!business) return;
    supabase
      .from("products")
      .select("id, name, unit_type, unit, pack_size, pack_price, stock_quantity")
      .eq("business_id", business.id)
      .eq("is_active", true)
      .gt("stock_quantity", 0)
      .order("name")
      .then(({ data }) => setProducts((data as Product[] | null) ?? []));
    fetchProductCosts(business.id).then(setCosts);
  }, [business?.id]);

  const matches = search.trim()
    ? products.filter((p) => p.name.toLowerCase().includes(search.toLowerCase()) && !lines.some((l) => l.product.id === p.id)).slice(0, 8)
    : [];
  const total = lines.reduce((s, l) => s + units(l).qty * units(l).cost, 0);

  async function save() {
    if (!business || !supplier) return;
    if (lines.length === 0) return showAlert("No products", "Add at least one product to return.");
    for (const l of lines) {
      const q = units(l).qty;
      if (!(q > 0)) return showAlert("Quantity", `Enter the quantity of ${l.product.name}.`);
      if (packSize(l.product) > 1 && q !== Math.floor(q))
        return showAlert("Quantity", `${l.product.name} is counted in whole packs and pieces.`);
      if (q > l.product.stock_quantity) return showAlert("Quantity", `Only ${formatQuantity(l.product.stock_quantity, l.product)} of ${l.product.name} is in stock.`);
      if (l.cost.trim() === "" || !(parseFloat(l.cost) >= 0)) return showAlert("Cost", `Enter the cost of ${l.product.name}.`);
    }
    setSaving(true);
    const { error } = await supabase.rpc("create_purchase_return", {
      p_business_id: business.id,
      p_supplier_id: supplier,
      p_items: lines.map((l) => ({ product_id: l.product.id, quantity: units(l).qty, unit_cost: units(l).cost })),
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
      <SearchInput placeholder="Search products..." value={search} onChangeText={setSearch} />
      {matches.length > 0 && (
        <View style={styles.results}>
          {matches.map((p) => (
            <Pressable
              key={p.id}
              style={styles.result}
              onPress={() => {
                const c = costs[p.id];
                const cost = c != null ? String(Math.round(c * packSize(p) * 100) / 100) : "";
                setLines((prev) => [...prev, { product: p, qty: "1", loose: "", cost }]);
                setSearch("");
              }}
            >
              <Text>{`${p.name} (${formatQuantity(p.stock_quantity, p)} in stock)`}</Text>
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
          <View style={{ flexDirection: "row", gap: 12, marginTop: 8 }}>
            <View style={{ flex: 1 }}>
              <Text style={formStyles.label}>{packSize(l.product) > 1 ? "Packs" : "Quantity"}</Text>
              <TextInput style={formStyles.input} keyboardType="decimal-pad" value={l.qty} onChangeText={(v) => setLines((prev) => prev.map((x) => (x.product.id === l.product.id ? { ...x, qty: v } : x)))} />
            </View>
            {packSize(l.product) > 1 && (
              <View style={{ flex: 1 }}>
                <Text style={formStyles.label}>{`Loose ${l.product.unit || "units"}`}</Text>
                <TextInput
                  style={formStyles.input}
                  keyboardType="number-pad"
                  placeholder="0"
                  value={l.loose}
                  onChangeText={(v) => setLines((prev) => prev.map((x) => (x.product.id === l.product.id ? { ...x, loose: v } : x)))}
                />
              </View>
            )}
            <View style={{ flex: 1 }}>
              <Text style={formStyles.label}>{packSize(l.product) > 1 ? "Cost per pack (Rs.)" : "Cost per unit (Rs.)"}</Text>
              <TextInput style={formStyles.input} keyboardType="decimal-pad" value={l.cost} onChangeText={(v) => setLines((prev) => prev.map((x) => (x.product.id === l.product.id ? { ...x, cost: v } : x)))} />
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
});
