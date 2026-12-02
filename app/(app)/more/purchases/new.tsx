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
import { UnitType, WEIGHT_UNIT_OPTIONS } from "../../../../src/lib/units";
import { formStyles } from "../../../../src/lib/formStyles";
import { theme } from "../../../../src/lib/theme";
import { Button } from "../../../../src/components/button";
import { SearchInput } from "../../../../src/components/search-input";
import { SegmentedControl } from "../../../../src/components/segmented-control";

type Product = { id: string; name: string; unit_type: UnitType; unit: string | null; selling_price: number };
type Supplier = { id: string; name: string; phone: string | null };
type Line = {
  key: string;
  // Existing product, or a new one made on this screen.
  product_id: string | null;
  name: string;
  unit_type: UnitType;
  unit: string | null;
  qty: string;
  cost: string;
  // Existing products: last cost and price, and an optional new price.
  lastCost: number | null;
  sellingPrice: number | null;
  newSelling: string;
  // New products only.
  sell: string;
};

const METHODS = [
  { label: "Cash", value: "cash" },
  { label: "Bank Transfer", value: "bank" },
  { label: "Other", value: "other" },
] as const;
const NEW_UNIT_TYPES = [
  { label: "Piece", value: "each" },
  { label: "Weight", value: "weight" },
] as const;
const WEIGHT_UNITS = WEIGHT_UNIT_OPTIONS.map((u) => ({ label: u, value: u }));
const DEFAULT_MARGIN = 0.2;

const num = (s: string) => parseFloat(s);
const round = (n: number) => Math.round(n * 100) / 100;

export default function NewPurchase() {
  const { business, permissions } = useBusiness();
  const { isConnected } = useNetwork();
  const router = useRouter();
  const canAddProducts = can(permissions, "products", "add");
  const canEditPrices = can(permissions, "products", "edit");

  const [suppliers, setSuppliers] = useState<Supplier[]>([]);
  const [supplierQuery, setSupplierQuery] = useState("");
  const [supplier, setSupplier] = useState<Supplier | null>(null);
  const [newSupplier, setNewSupplier] = useState<{ name: string; phone: string } | null>(null);

  const [products, setProducts] = useState<Product[]>([]);
  const [costs, setCosts] = useState<Record<string, number>>({});
  const [search, setSearch] = useState("");
  const [lines, setLines] = useState<Line[]>([]);

  const [paid, setPaid] = useState("");
  const [paidTouched, setPaidTouched] = useState(false);
  const [method, setMethod] = useState<"cash" | "bank" | "other">("cash");
  const [notes, setNotes] = useState("");
  const [saving, setSaving] = useState(false);
  const [done, setDone] = useState<{ number: string; total: number; supplierId: string | null } | null>(null);

  function loadLists() {
    if (!business) return;
    supabase
      .from("suppliers")
      .select("id, name, phone")
      .eq("business_id", business.id)
      .order("name")
      .then(({ data }) => setSuppliers((data as Supplier[] | null) ?? []));
    supabase
      .from("products")
      .select("id, name, unit_type, unit, selling_price")
      .eq("business_id", business.id)
      .eq("is_active", true)
      .order("name")
      .then(({ data }) => setProducts((data as Product[] | null) ?? []));
    fetchProductCosts(business.id).then(setCosts);
  }

  useEffect(loadLists, [business?.id]);

  const total = lines.reduce((sum, l) => sum + (num(l.qty) || 0) * (num(l.cost) || 0), 0);
  const paidNum = paidTouched ? num(paid) || 0 : total;
  const hasSupplier = !!supplier || !!newSupplier?.name.trim();

  const supplierMatches =
    supplierQuery.trim() && !supplier && !newSupplier
      ? suppliers.filter((s) => s.name.toLowerCase().includes(supplierQuery.toLowerCase())).slice(0, 6)
      : [];
  const productMatches = search.trim()
    ? products
        .filter((p) => p.name.toLowerCase().includes(search.toLowerCase()) && !lines.some((l) => l.product_id === p.id))
        .slice(0, 8)
    : [];
  const exactProduct = products.some((p) => p.name.toLowerCase() === search.trim().toLowerCase());

  function addExisting(p: Product) {
    const last = costs[p.id] ?? null;
    setLines((prev) => [
      ...prev,
      {
        key: p.id,
        product_id: p.id,
        name: p.name,
        unit_type: p.unit_type,
        unit: p.unit,
        qty: "1",
        cost: last != null ? String(round(last)) : "",
        lastCost: last,
        sellingPrice: Number(p.selling_price),
        newSelling: "",
        sell: "",
      },
    ]);
    setSearch("");
  }

  function addNew(name: string) {
    setLines((prev) => [
      ...prev,
      {
        key: `new-${Date.now()}`,
        product_id: null,
        name: name.trim(),
        unit_type: "each",
        unit: null,
        qty: "1",
        cost: "",
        lastCost: null,
        sellingPrice: null,
        newSelling: "",
        sell: "",
      },
    ]);
    setSearch("");
  }

  function update(key: string, patch: Partial<Line>) {
    setLines((prev) => prev.map((l) => (l.key === key ? { ...l, ...patch } : l)));
  }

  function reset() {
    setSupplier(null);
    setNewSupplier(null);
    setSupplierQuery("");
    setLines([]);
    setPaid("");
    setPaidTouched(false);
    setNotes("");
    setDone(null);
    loadLists();
  }

  async function save() {
    if (!business) return;
    if (lines.length === 0) return showAlert("No products", "Add at least one product to the purchase.");
    for (const l of lines) {
      const q = num(l.qty);
      if (!(q > 0)) return showAlert("Quantity", `Enter the quantity of ${l.name}.`);
      if (l.unit_type !== "weight" && q !== Math.floor(q)) return showAlert("Quantity", `${l.name} is counted in whole pieces.`);
      if (l.cost.trim() === "" || !(num(l.cost) >= 0)) return showAlert("Cost", `Enter the cost of ${l.name}.`);
      if (!l.product_id && (l.sell.trim() === "" || !(num(l.sell) >= 0)))
        return showAlert("Selling price", `Enter the selling price of ${l.name}.`);
      if (!l.product_id && !l.name) return showAlert("Product", "Enter a name for the new product.");
    }
    if (newSupplier && !newSupplier.name.trim()) return showAlert("Supplier", "Enter the supplier's name.");
    if (paidNum < 0 || paidNum > total + 0.005) return showAlert("Amount paid", "The amount paid must be between 0 and the purchase total.");
    if (!hasSupplier && paidNum < total - 0.005) return showAlert("Supplier", "Choose a supplier to buy on credit.");

    setSaving(true);
    const { data, error } = await supabase.rpc("create_purchase", {
      p_business_id: business.id,
      p_supplier_id: supplier?.id ?? null,
      p_new_supplier: newSupplier ? { name: newSupplier.name.trim(), phone: newSupplier.phone.trim() } : null,
      p_items: lines.map((l) =>
        l.product_id
          ? {
              product_id: l.product_id,
              quantity: num(l.qty),
              unit_cost: num(l.cost),
              ...(l.newSelling.trim() !== "" && num(l.newSelling) >= 0 ? { new_selling_price: num(l.newSelling) } : {}),
            }
          : {
              new_product: { name: l.name, unit_type: l.unit_type, unit: l.unit, selling_price: num(l.sell) },
              quantity: num(l.qty),
              unit_cost: num(l.cost),
            },
      ),
      p_amount_paid: round(paidNum),
      p_payment_method: method,
      p_notes: notes.trim() || null,
    });
    setSaving(false);
    if (error) return showAlert("Error", error.message);
    const result = data as { purchase_number: string; total: number; supplier_id: string | null };
    setDone({ number: result.purchase_number, total: Number(result.total), supplierId: result.supplier_id });
  }

  if (!can(permissions, "purchases", "add")) {
    return (
      <View style={formStyles.centered}>
        <Text style={formStyles.muted}>You don&apos;t have permission to record purchases.</Text>
      </View>
    );
  }

  if (done) {
    return (
      <View style={[formStyles.centered, { gap: 12 }]}>
        <Text style={{ fontSize: 22, fontWeight: "600", color: theme.colors.text }}>Stock received</Text>
        <Text style={formStyles.muted}>
          {done.number} · {formatCurrency(done.total)}
        </Text>
        <Text style={[formStyles.muted, { textAlign: "center" }]}>Stock and cost prices are updated.</Text>
        <Button title="New purchase" onPress={reset} style={{ minWidth: 220 }} />
        {done.supplierId && (
          <Button
            title="Supplier's khata"
            variant="outline"
            style={{ minWidth: 220 }}
            onPress={() => router.replace(`/(app)/more/purchases/supplier/${done.supplierId}`)}
          />
        )}
        <Button title="View products" variant="outline" style={{ minWidth: 220 }} onPress={() => router.push("/(app)/products")} />
      </View>
    );
  }

  return (
    <ScrollView contentContainerStyle={formStyles.container} keyboardShouldPersistTaps="handled">
      {/* 1. Supplier */}
      <Text style={formStyles.label}>Supplier</Text>
      {supplier ? (
        <View style={[formStyles.card, formStyles.rowBetween]}>
          <View>
            <Text style={styles.strong}>{supplier.name}</Text>
            {supplier.phone ? <Text style={formStyles.muted}>{supplier.phone}</Text> : null}
          </View>
          <Pressable onPress={() => setSupplier(null)} hitSlop={8}>
            <Text style={styles.link}>Change</Text>
          </Pressable>
        </View>
      ) : newSupplier ? (
        <View style={formStyles.card}>
          <View style={formStyles.rowBetween}>
            <Text style={styles.badge}>New supplier</Text>
            <Pressable onPress={() => setNewSupplier(null)} hitSlop={8}>
              <Text style={styles.link}>Cancel</Text>
            </Pressable>
          </View>
          <TextInput
            style={[formStyles.input, { marginTop: 8 }]}
            placeholder="Supplier name *"
            value={newSupplier.name}
            onChangeText={(v) => setNewSupplier({ ...newSupplier, name: v })}
          />
          <TextInput
            style={[formStyles.input, { marginBottom: 0 }]}
            placeholder="Phone (optional)"
            keyboardType="phone-pad"
            value={newSupplier.phone}
            onChangeText={(v) => setNewSupplier({ ...newSupplier, phone: v })}
          />
        </View>
      ) : (
        <>
          <SearchInput placeholder="Search or type a new supplier" value={supplierQuery} onChangeText={setSupplierQuery} />
          {supplierQuery.trim() !== "" && (
            <View style={styles.results}>
              {supplierMatches.map((s) => (
                <Pressable
                  key={s.id}
                  style={styles.result}
                  onPress={() => {
                    setSupplier(s);
                    setSupplierQuery("");
                  }}
                >
                  <Text>{s.name}</Text>
                </Pressable>
              ))}
              {!suppliers.some((s) => s.name.toLowerCase() === supplierQuery.trim().toLowerCase()) && (
                <Pressable
                  style={styles.result}
                  onPress={() => {
                    setNewSupplier({ name: supplierQuery.trim(), phone: "" });
                    setSupplierQuery("");
                  }}
                >
                  <Text style={styles.link}>{`+ New supplier: ${supplierQuery.trim()}`}</Text>
                </Pressable>
              )}
            </View>
          )}
          <Text style={[formStyles.hint, { marginTop: 6 }]}>Leave empty if you paid the full bill and don&apos;t need a khata.</Text>
        </>
      )}

      {/* 2. Items on the bill */}
      <Text style={formStyles.sectionTitle}>Items on the bill</Text>
      <SearchInput placeholder="Search or type a new product" value={search} onChangeText={setSearch} />
      {search.trim() !== "" && (
        <View style={styles.results}>
          {productMatches.map((p) => (
            <Pressable key={p.id} style={styles.result} onPress={() => addExisting(p)}>
              <Text>{p.name}</Text>
            </Pressable>
          ))}
          {!exactProduct && canAddProducts && (
            <Pressable style={styles.result} onPress={() => addNew(search)}>
              <Text style={styles.link}>{`+ New product: ${search.trim()}`}</Text>
            </Pressable>
          )}
        </View>
      )}

      {lines.length === 0 && (
        <Text style={[formStyles.hint, { marginTop: theme.spacing.sm }]}>
          Add each item from the supplier&apos;s bill. New items are created here, no need to add them in Products first.
        </Text>
      )}

      {lines.map((l) => {
        const cost = num(l.cost);
        const lineTotal = (num(l.qty) || 0) * (cost || 0);
        const costRose = l.product_id && l.lastCost != null && cost > l.lastCost + 0.005;
        const suggestedSell =
          l.product_id && costRose && l.sellingPrice != null && l.lastCost
            ? Math.round((l.sellingPrice * cost) / l.lastCost)
            : cost > 0
              ? Math.round(cost * (1 + DEFAULT_MARGIN))
              : null;
        return (
          <View key={l.key} style={[formStyles.card, { marginTop: theme.spacing.sm }]}>
            <View style={formStyles.rowBetween}>
              {l.product_id ? (
                <Text style={styles.lineName} numberOfLines={1}>{l.name}</Text>
              ) : (
                <TextInput
                  style={[formStyles.input, styles.nameInput]}
                  value={l.name}
                  onChangeText={(v) => update(l.key, { name: v })}
                  placeholder="Product name *"
                />
              )}
              <Pressable onPress={() => setLines((prev) => prev.filter((x) => x.key !== l.key))} hitSlop={8}>
                <Text style={{ color: theme.colors.error }}>Remove</Text>
              </Pressable>
            </View>
            {!l.product_id && <Text style={styles.badge}>New product</Text>}

            {!l.product_id && (
              <View style={{ marginTop: 8 }}>
                <SegmentedControl
                  options={NEW_UNIT_TYPES}
                  value={l.unit_type === "weight" ? "weight" : "each"}
                  onChange={(v) => update(l.key, { unit_type: v, unit: v === "weight" ? (l.unit ?? "kg") : null })}
                />
                {l.unit_type === "weight" && (
                  <SegmentedControl
                    options={WEIGHT_UNITS}
                    value={(l.unit ?? "kg") as (typeof WEIGHT_UNIT_OPTIONS)[number]}
                    onChange={(v) => update(l.key, { unit: v })}
                  />
                )}
              </View>
            )}

            <View style={styles.lineRow}>
              <View style={{ flex: 1 }}>
                <Text style={formStyles.label}>{l.unit_type === "weight" ? `Quantity (${l.unit ?? "kg"})` : "Quantity"}</Text>
                <TextInput style={[formStyles.input, styles.small]} keyboardType="decimal-pad" value={l.qty} onChangeText={(v) => update(l.key, { qty: v })} />
              </View>
              <View style={{ flex: 1 }}>
                <Text style={formStyles.label}>Cost per unit (Rs.)</Text>
                <TextInput style={[formStyles.input, styles.small]} keyboardType="decimal-pad" value={l.cost} onChangeText={(v) => update(l.key, { cost: v })} />
              </View>
            </View>

            {/* New product: its selling price, with a suggestion from the cost. */}
            {!l.product_id && (
              <View>
                <Text style={formStyles.label}>Selling price (Rs.) *</Text>
                <TextInput style={[formStyles.input, styles.small]} keyboardType="decimal-pad" value={l.sell} onChangeText={(v) => update(l.key, { sell: v })} />
                {suggestedSell != null && l.sell.trim() === "" && (
                  <Pressable onPress={() => update(l.key, { sell: String(suggestedSell) })}>
                    <Text style={styles.link}>{`Use ${formatCurrency(suggestedSell)} (20% profit)`}</Text>
                  </Pressable>
                )}
              </View>
            )}

            {/* Existing product whose cost went up: offer to raise its price too. */}
            {costRose && canEditPrices && (
              <View style={styles.priceNote}>
                <Text style={styles.priceNoteText}>
                  {`Cost went up from ${formatCurrency(l.lastCost ?? 0)} to ${formatCurrency(cost)}. Selling price is ${formatCurrency(l.sellingPrice ?? 0)}.`}
                </Text>
                {l.newSelling.trim() === "" ? (
                  <View style={{ flexDirection: "row", gap: 16, marginTop: 6 }}>
                    {suggestedSell != null && (
                      <Pressable onPress={() => update(l.key, { newSelling: String(suggestedSell) })}>
                        <Text style={styles.link}>{`Make it ${formatCurrency(suggestedSell)}`}</Text>
                      </Pressable>
                    )}
                    <Pressable onPress={() => update(l.key, { newSelling: String(l.sellingPrice ?? "") })}>
                      <Text style={styles.link}>Set my own price</Text>
                    </Pressable>
                  </View>
                ) : (
                  <View style={[styles.lineRow, { alignItems: "center" }]}>
                    <Text style={formStyles.label}>New selling price</Text>
                    <TextInput
                      style={[formStyles.input, styles.small, { flex: 1 }]}
                      keyboardType="decimal-pad"
                      value={l.newSelling}
                      onChangeText={(v) => update(l.key, { newSelling: v })}
                    />
                    <Pressable onPress={() => update(l.key, { newSelling: "" })} hitSlop={8}>
                      <Text style={formStyles.muted}>Keep old</Text>
                    </Pressable>
                  </View>
                )}
              </View>
            )}

            <Text style={[formStyles.muted, { marginTop: 6 }]}>{formatCurrency(lineTotal)}</Text>
          </View>
        );
      })}

      {/* 3. Payment */}
      <View style={[formStyles.card, formStyles.rowBetween, { marginTop: theme.spacing.md }]}>
        <Text style={formStyles.muted}>Bill total</Text>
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
      {hasSupplier && total - paidNum > 0.005 && (
        <Text style={formStyles.hint}>{`${formatCurrency(total - paidNum)} will be added to what you owe this supplier.`}</Text>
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
        title={!isConnected ? "No Internet — Can't Save" : saving ? "Saving..." : "Save — stock received"}
        onPress={save}
        disabled={!isConnected}
        loading={saving}
      />
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  results: { backgroundColor: theme.colors.surface, borderWidth: 1, borderColor: theme.colors.border, borderRadius: 10, marginTop: 4 },
  result: { padding: theme.spacing.md, borderBottomWidth: 1, borderBottomColor: theme.colors.raised },
  link: { color: theme.colors.primary, fontWeight: "500" },
  strong: { fontWeight: "600", color: theme.colors.text },
  badge: { color: theme.colors.primary, fontSize: 12, fontWeight: "500", marginTop: 4 },
  lineName: { fontWeight: "500", color: theme.colors.text, flex: 1 },
  nameInput: { flex: 1, marginBottom: 0, marginRight: 12 },
  lineRow: { flexDirection: "row", gap: 12, marginTop: theme.spacing.sm },
  small: { marginBottom: 4 },
  priceNote: { backgroundColor: "#FEF3C7", borderRadius: 8, padding: 10, marginTop: 8 },
  priceNoteText: { color: "#92400E", fontSize: 13 },
});
