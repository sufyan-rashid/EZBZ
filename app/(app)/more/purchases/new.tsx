import { Picker } from "@react-native-picker/picker";
import { useRouter } from "expo-router";
import { useEffect, useState } from "react";
import { Pressable, ScrollView, StyleSheet, View } from "react-native";
import { Text, TextInput } from "../../../../src/components/translated";
import { supabase } from "../../../../src/lib/supabase";
import { showAlert } from "../../../../src/lib/alert";
import { useBusiness } from "../../../../src/hooks/useBusiness";
import { useNetwork } from "../../../../src/hooks/useNetwork";
import { can } from "../../../../src/lib/permissions";
import { formatCurrency } from "../../../../src/lib/currency";
import { fetchProductCosts } from "../../../../src/lib/productCosts";
import { UnitType } from "../../../../src/lib/units";
import { formStyles } from "../../../../src/lib/formStyles";
import { theme } from "../../../../src/lib/theme";
import { Button } from "../../../../src/components/button";
import { SearchInput } from "../../../../src/components/search-input";
import { SegmentedControl } from "../../../../src/components/segmented-control";

type Product = { id: string; name: string; unit_type: UnitType; unit: string | null };
type Line = { product_id: string; name: string; unit_type: UnitType; unit: string | null; qty: string; cost: string };

const METHODS = [
  { label: "Cash", value: "cash" },
  { label: "Bank Transfer", value: "bank" },
  { label: "Other", value: "other" },
] as const;

export default function NewPurchase() {
  const { business, permissions } = useBusiness();
  const { isConnected } = useNetwork();
  const router = useRouter();
  const [suppliers, setSuppliers] = useState<{ id: string; name: string }[]>([]);
  const [supplierId, setSupplierId] = useState("");
  const [products, setProducts] = useState<Product[]>([]);
  const [costs, setCosts] = useState<Record<string, number>>({});
  const [search, setSearch] = useState("");
  const [lines, setLines] = useState<Line[]>([]);
  const [paid, setPaid] = useState("");
  const [paidTouched, setPaidTouched] = useState(false);
  const [method, setMethod] = useState<"cash" | "bank" | "other">("cash");
  const [notes, setNotes] = useState("");
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!business) return;
    supabase
      .from("suppliers")
      .select("id, name")
      .eq("business_id", business.id)
      .order("name")
      .then(({ data }) => setSuppliers(data ?? []));
    supabase
      .from("products")
      .select("id, name, unit_type, unit")
      .eq("business_id", business.id)
      .eq("is_active", true)
      .order("name")
      .then(({ data }) => setProducts((data as Product[] | null) ?? []));
    // Last known cost, to prefill each line (only for members allowed to see costs).
    fetchProductCosts(business.id).then(setCosts);
  }, [business?.id]);

  const total = lines.reduce((sum, l) => sum + (parseFloat(l.qty) || 0) * (parseFloat(l.cost) || 0), 0);
  const paidNum = paidTouched ? parseFloat(paid) || 0 : total;
  const matches = search.trim()
    ? products.filter((p) => p.name.toLowerCase().includes(search.toLowerCase()) && !lines.some((l) => l.product_id === p.id)).slice(0, 20)
    : [];

  function addLine(p: Product) {
    const cost = costs[p.id];
    setLines((prev) => [
      ...prev,
      { product_id: p.id, name: p.name, unit_type: p.unit_type, unit: p.unit, qty: "1", cost: cost != null ? String(Math.round(cost * 100) / 100) : "" },
    ]);
    setSearch("");
  }

  function update(id: string, field: "qty" | "cost", value: string) {
    setLines((prev) => prev.map((l) => (l.product_id === id ? { ...l, [field]: value } : l)));
  }

  async function save() {
    if (!business) return;
    if (lines.length === 0) return showAlert("No products", "Add at least one product to the purchase.");
    for (const l of lines) {
      const q = parseFloat(l.qty);
      const c = parseFloat(l.cost);
      if (!(q > 0)) return showAlert("Quantity", `Enter the quantity of ${l.name}.`);
      if (l.unit_type !== "weight" && q !== Math.floor(q)) return showAlert("Quantity", `${l.name} is counted in whole pieces.`);
      if (!(c >= 0) || l.cost.trim() === "") return showAlert("Cost", `Enter the cost of ${l.name}.`);
    }
    if (paidNum < 0 || paidNum > total + 0.005) return showAlert("Amount paid", "The amount paid must be between 0 and the purchase total.");
    if (!supplierId && paidNum < total - 0.005) return showAlert("Supplier", "Choose a supplier to buy on credit.");
    setSaving(true);
    const { error } = await supabase.rpc("create_purchase", {
      p_business_id: business.id,
      p_supplier_id: supplierId || null,
      p_items: lines.map((l) => ({ product_id: l.product_id, quantity: parseFloat(l.qty), unit_cost: parseFloat(l.cost) })),
      p_amount_paid: Math.round(paidNum * 100) / 100,
      p_payment_method: method,
      p_notes: notes.trim() || null,
    });
    setSaving(false);
    if (error) return showAlert("Error", error.message);
    showAlert("Purchase saved", "Stock and cost prices are updated.");
    router.back();
  }

  if (!can(permissions, "purchases", "add")) {
    return (
      <View style={formStyles.centered}>
        <Text style={formStyles.muted}>You don&apos;t have permission to record purchases.</Text>
      </View>
    );
  }

  return (
    <ScrollView contentContainerStyle={formStyles.container}>
      <Text style={formStyles.label}>Supplier</Text>
      <View style={formStyles.pickerWrapper}>
        <Picker selectedValue={supplierId} onValueChange={(v) => setSupplierId(String(v))}>
          <Picker.Item label="No supplier (paid in full)" value="" />
          {suppliers.map((s) => (
            <Picker.Item key={s.id} label={s.name} value={s.id} />
          ))}
        </Picker>
      </View>

      <Text style={formStyles.label}>Products</Text>
      <SearchInput placeholder="Search products..." value={search} onChangeText={setSearch} />
      {matches.length > 0 && (
        <View style={styles.results}>
          {matches.map((p) => (
            <Pressable key={p.id} style={styles.result} onPress={() => addLine(p)}>
              <Text>{p.name}</Text>
            </Pressable>
          ))}
        </View>
      )}

      {lines.length === 0 ? (
        <Text style={[formStyles.hint, { marginTop: theme.spacing.sm }]}>Search and tap a product to add it.</Text>
      ) : (
        lines.map((l) => (
          <View key={l.product_id} style={[formStyles.card, { marginTop: theme.spacing.sm }]}>
            <View style={formStyles.rowBetween}>
              <Text style={styles.lineName} numberOfLines={1}>{l.name}</Text>
              <Pressable onPress={() => setLines((prev) => prev.filter((x) => x.product_id !== l.product_id))} hitSlop={8}>
                <Text style={{ color: theme.colors.error }}>Remove</Text>
              </Pressable>
            </View>
            <View style={styles.lineRow}>
              <View style={{ flex: 1 }}>
                <Text style={formStyles.label}>{l.unit_type === "weight" ? `Quantity (${l.unit ?? ""})` : "Quantity"}</Text>
                <TextInput style={[formStyles.input, styles.small]} keyboardType="decimal-pad" value={l.qty} onChangeText={(v) => update(l.product_id, "qty", v)} />
              </View>
              <View style={{ flex: 1 }}>
                <Text style={formStyles.label}>Cost per unit (Rs.)</Text>
                <TextInput style={[formStyles.input, styles.small]} keyboardType="decimal-pad" value={l.cost} onChangeText={(v) => update(l.product_id, "cost", v)} />
              </View>
            </View>
            <Text style={formStyles.muted}>
              {formatCurrency((parseFloat(l.qty) || 0) * (parseFloat(l.cost) || 0))}
            </Text>
          </View>
        ))
      )}

      <View style={[formStyles.card, formStyles.rowBetween, { marginTop: theme.spacing.md }]}>
        <Text style={formStyles.muted}>Total</Text>
        <Text style={formStyles.big}>{formatCurrency(total)}</Text>
      </View>

      <Text style={formStyles.label}>Amount paid now</Text>
      <TextInput
        style={formStyles.input}
        keyboardType="decimal-pad"
        value={paidTouched ? paid : total.toFixed(2)}
        onChangeText={(v) => {
          setPaidTouched(true);
          setPaid(v);
        }}
      />
      {supplierId && total - paidNum > 0.005 && (
        <Text style={formStyles.hint}>{formatCurrency(total - paidNum)} will be added to what you owe this supplier.</Text>
      )}
      <SegmentedControl options={METHODS} value={method} onChange={setMethod} />
      <TextInput
        style={[formStyles.input, { height: 70 }]}
        placeholder="Notes (optional)"
        multiline
        value={notes}
        onChangeText={setNotes}
      />
      <Button
        title={!isConnected ? "No Internet — Can't Save" : saving ? "Saving..." : "Save Purchase"}
        onPress={save}
        disabled={!isConnected}
        loading={saving}
      />
      <Text style={[formStyles.hint, { marginTop: theme.spacing.sm }]}>
        Saving adds the stock and updates each product&apos;s cost to the average of old and new stock.
      </Text>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  results: { backgroundColor: theme.colors.surface, borderWidth: 1, borderColor: theme.colors.border, borderRadius: 10, marginTop: 4 },
  result: { padding: theme.spacing.md, borderBottomWidth: 1, borderBottomColor: theme.colors.raised },
  lineName: { fontWeight: "500", color: theme.colors.text, flex: 1 },
  lineRow: { flexDirection: "row", gap: 12, marginTop: theme.spacing.sm },
  small: { marginBottom: 4 },
});
