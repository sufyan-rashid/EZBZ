import { useLocalSearchParams, useRouter } from "expo-router";
import { useEffect, useRef, useState } from "react";
import { Pressable, ScrollView, StyleSheet, View } from "react-native";
import { Text, TextInput } from "../../../../src/components/translated";
import { supabase } from "../../../../src/lib/supabase";
import { fetchAll } from "../../../../src/lib/fetchAll";
import { showAlert } from "../../../../src/lib/alert";
import { useBusiness } from "../../../../src/hooks/useBusiness";
import { useSubscription } from "../../../../src/hooks/useSubscription";
import { useNetwork } from "../../../../src/hooks/useNetwork";
import { can } from "../../../../src/lib/permissions";
import { DEFAULT_MARGIN, profitOf, suggestPrice } from "../../../../src/lib/pricing";
import { formatCurrency } from "../../../../src/lib/currency";
import { fetchProductCosts } from "../../../../src/lib/productCosts";
import { UnitType, WEIGHT_UNIT_OPTIONS } from "../../../../src/lib/units";
import { parseExpiry } from "../../../../src/lib/expiry";
import { ExpiryHint } from "../../../../src/components/product-batches";
import { formStyles } from "../../../../src/lib/formStyles";
import { theme } from "../../../../src/lib/theme";
import { Button } from "../../../../src/components/button";
import { SearchInput } from "../../../../src/components/search-input";
import { SegmentedControl } from "../../../../src/components/segmented-control";

type Product = {
  id: string;
  name: string;
  unit_type: UnitType;
  unit: string | null;
  selling_price: number;
  pack_size: number | null;
  pack_price: number | null;
};
type Supplier = { id: string; name: string; phone: string | null };
type Line = {
  key: string;
  // Existing product, or a new one made on this screen.
  product_id: string | null;
  name: string;
  unit_type: UnitType;
  unit: string | null;
  // For pack items qty is whole packs and cost is per pack; loose adds single
  // units. Everything is sent to the server in single units.
  qty: string;
  cost: string;
  loose: string;
  packSize: string;
  // New pack products: what a full pack sells for.
  packSell: string;
  // Existing products: last cost and price, and an optional new price.
  lastCost: number | null;
  sellingPrice: number | null;
  // Pack items: current price of a full pack. newSelling is then a pack price.
  packPrice: number | null;
  newSelling: string;
  // New products only.
  sell: string;
  // Supplier's deal on this line: free pieces and a discount.
  free: string;
  discType: "flat" | "percentage";
  discValue: string;
  showDeal: boolean;
  // Medicines (when the shop tracks expiry): batch number and expiry as typed.
  batchNo: string;
  expiry: string;
};

// Batch and expiry for create_purchase, when an expiry was entered.
function batchOf(l: Line): { batch_no?: string | null; expiry_date?: string } {
  const expiry = l.expiry.trim() ? parseExpiry(l.expiry) : null;
  return expiry ? { batch_no: l.batchNo.trim() || null, expiry_date: expiry } : {};
}

const METHODS = [
  { label: "Cash", value: "cash" },
  { label: "Bank Transfer", value: "bank" },
  { label: "Other", value: "other" },
] as const;
const NEW_UNIT_TYPES = [
  { label: "Piece", value: "each" },
  { label: "Weight", value: "weight" },
  { label: "Pack + Loose Units", value: "pack" },
] as const;
const WEIGHT_UNITS = WEIGHT_UNIT_OPTIONS.map((u) => ({ label: u, value: u }));
const DISCOUNT_TYPES = [
  { label: "Rs.", value: "flat" },
  { label: "%", value: "percentage" },
] as const;

// A line in single units: pack items count packs and loose pieces.
function base(l: { unit_type: UnitType; qty: string; cost: string; loose: string; packSize: string }) {
  if (l.unit_type === "pack") {
    const size = parseFloat(l.packSize) || 0;
    const qty = (parseFloat(l.qty) || 0) * size + (parseFloat(l.loose) || 0);
    return { qty, cost: size > 0 ? (parseFloat(l.cost) || 0) / size : 0, size };
  }
  return { qty: parseFloat(l.qty) || 0, cost: parseFloat(l.cost) || 0, size: 1 };
}

// What one line costs after its own discount.
function lineNet(l: { unit_type: UnitType; qty: string; cost: string; loose: string; packSize: string; discType: "flat" | "percentage"; discValue: string }) {
  const b = base(l);
  const gross = b.qty * b.cost;
  const d = parseFloat(l.discValue) || 0;
  const discount = l.discType === "percentage" ? (gross * Math.min(d, 100)) / 100 : Math.min(d, gross);
  return { gross, discount, net: gross - discount };
}

const num = (s: string) => parseFloat(s);
const round = (n: number) => Math.round(n * 100) / 100;

export default function NewPurchase() {
  const { business, permissions } = useBusiness();
  // Without the Stock module stock isn't counted, so it isn't mentioned.
  const stockOn = useSubscription().hasModule("stock");
  const trackExpiry = !!business?.track_expiry;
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
  const [billDiscType, setBillDiscType] = useState<"flat" | "percentage">("flat");
  const [billDiscValue, setBillDiscValue] = useState("");
  const [saving, setSaving] = useState(false);
  // When the unpaid part should be paid to the supplier.
  const [payBy, setPayBy] = useState<"none" | "7" | "15" | "30">("none");
  const { repeat } = useLocalSearchParams<{ repeat?: string }>();
  const repeated = useRef(false);
  const [done, setDone] = useState<{ number: string; total: number; supplierId: string | null } | null>(null);

  function loadLists() {
    if (!business) return;
    supabase
      .from("suppliers")
      .select("id, name, phone")
      .eq("business_id", business.id)
      .order("name")
      .then(({ data }) => setSuppliers((data as Supplier[] | null) ?? []));
    fetchAll<Product>(() =>
      supabase
        .from("products")
        .select("id, name, unit_type, unit, selling_price, pack_size, pack_price")
        .eq("business_id", business.id)
        .eq("is_active", true)
        .order("name"),
    ).then(({ data }) => setProducts(data ?? []));
    fetchProductCosts(business.id).then(setCosts);
  }

  useEffect(loadLists, [business?.id]);

  // "Repeat last purchase": the same supplier and items, ready to edit.
  useEffect(() => {
    if (!repeat || repeated.current || products.length === 0) return;
    repeated.current = true;
    supabase
      .from("purchases")
      .select("supplier_id, suppliers(id, name, phone), purchase_items(product_id, quantity, free_quantity, list_unit_cost, unit_cost)")
      .eq("id", repeat)
      .maybeSingle()
      .then(({ data }) => {
        if (!data) return;
        const sup = (data as any).suppliers;
        if (sup) setSupplier({ id: sup.id, name: sup.name, phone: sup.phone });
        const next: Line[] = [];
        for (const it of ((data as any).purchase_items ?? []) as any[]) {
          const p = products.find((x) => x.id === it.product_id);
          if (!p) continue;
          const paidQty = Number(it.quantity) - Number(it.free_quantity ?? 0);
          const unitCost = Number(it.list_unit_cost ?? it.unit_cost);
          const size = p.unit_type === "pack" ? Number(p.pack_size ?? 1) : 1;
          next.push({
            key: p.id,
            product_id: p.id,
            name: p.name,
            unit_type: p.unit_type,
            unit: p.unit,
            qty: String(p.unit_type === "pack" ? Math.floor(paidQty / size) : paidQty),
            cost: String(round(unitCost * size)),
            loose: p.unit_type === "pack" ? String(paidQty % size || "") : "",
            packSize: p.unit_type === "pack" ? String(size) : "",
            packSell: "",
            lastCost: costs[p.id] ?? null,
            sellingPrice: Number(p.selling_price),
            packPrice: p.pack_price != null ? Number(p.pack_price) : null,
            newSelling: "",
            sell: "",
            free: "",
            discType: "flat",
            discValue: "",
            showDeal: false,
            batchNo: "",
            expiry: "",
          });
        }
        setLines(next);
      });
  }, [repeat, products, costs]);

  const itemsGross = lines.reduce((sum, l) => sum + lineNet(l).gross, 0);
  const lineDiscounts = lines.reduce((sum, l) => sum + lineNet(l).discount, 0);
  const subtotal = itemsGross - lineDiscounts;
  const billDiscNum = num(billDiscValue) || 0;
  const billDiscount =
    billDiscType === "percentage" ? (subtotal * Math.min(billDiscNum, 100)) / 100 : Math.min(billDiscNum, subtotal);
  const total = subtotal - billDiscount;
  // Real cost of one received unit, after both discounts and free pieces.
  function effectiveCost(l: Line) {
    const { net } = lineNet(l);
    const share = subtotal > 0 ? (billDiscount * net) / subtotal : 0;
    const received = base(l).qty + (num(l.free) || 0);
    return received > 0 ? (net - share) / received : 0;
  }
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
        cost: last != null ? String(round(p.unit_type === "pack" ? last * (p.pack_size ?? 1) : last)) : "",
        loose: "",
        packSize: p.unit_type === "pack" ? String(p.pack_size ?? 1) : "",
        packSell: "",
        lastCost: last,
        sellingPrice: Number(p.selling_price),
        packPrice: p.pack_price != null ? Number(p.pack_price) : null,
        newSelling: "",
        sell: "",
        free: "",
        discType: "flat",
        discValue: "",
        showDeal: false,
        batchNo: "",
        expiry: "",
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
        loose: "",
        packSize: "",
        packSell: "",
        lastCost: null,
        sellingPrice: null,
        packPrice: null,
        newSelling: "",
        sell: "",
        free: "",
        discType: "flat",
        discValue: "",
        showDeal: false,
        batchNo: "",
        expiry: "",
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
    setBillDiscValue("");
    setBillDiscType("flat");
    setPayBy("none");
    setDone(null);
    loadLists();
  }

  async function save() {
    if (!business) return;
    if (lines.length === 0) return showAlert("No products", "Add at least one product to the purchase.");
    for (const l of lines) {
      if (l.unit_type === "pack") {
        const size = num(l.packSize);
        if (!(size > 0) || size !== Math.floor(size)) return showAlert("Pack size", `Enter how many units are in one pack of ${l.name}.`);
        const packs = num(l.qty) || 0;
        const loose = num(l.loose) || 0;
        if (packs < 0 || loose < 0 || packs !== Math.floor(packs) || loose !== Math.floor(loose))
          return showAlert("Quantity", `${l.name} is counted in whole packs and pieces.`);
        if (!l.product_id && (l.packSell.trim() === "" || !(num(l.packSell) >= 0)))
          return showAlert("Selling price", `Enter the price of a full pack of ${l.name}.`);
        if (!l.product_id && !(l.unit ?? "").trim()) return showAlert("Unit", `Enter the unit name of ${l.name}, e.g. tablet.`);
      }
      const q = base(l).qty;
      if (!(q > 0)) return showAlert("Quantity", `Enter the quantity of ${l.name}.`);
      if (l.unit_type === "each" && q !== Math.floor(q)) return showAlert("Quantity", `${l.name} is counted in whole pieces.`);
      if (l.cost.trim() === "" || !(num(l.cost) >= 0)) return showAlert("Cost", `Enter the cost of ${l.name}.`);
      if (!l.product_id && (l.sell.trim() === "" || !(num(l.sell) >= 0)))
        return showAlert("Selling price", `Enter the selling price of ${l.name}.`);
      if (!l.product_id && !l.name) return showAlert("Product", "Enter a name for the new product.");
      const free = num(l.free) || 0;
      if (free < 0 || (l.unit_type !== "weight" && free !== Math.floor(free)))
        return showAlert("Free quantity", `Check the free quantity of ${l.name}.`);
      if (trackExpiry && l.expiry.trim() && !parseExpiry(l.expiry))
        return showAlert("Expiry", `Check the expiry date of ${l.name}. Write it like 06/2027.`);
      if (trackExpiry && l.batchNo.trim() && !l.expiry.trim())
        return showAlert("Expiry", `Enter the expiry date of ${l.name}'s batch.`);
      const d = num(l.discValue) || 0;
      if (d < 0 || (l.discType === "percentage" ? d > 100 : d > lineNet({ ...l, discValue: "0" }).gross))
        return showAlert("Discount", `Check the discount on ${l.name}.`);
    }
    if (billDiscNum < 0 || (billDiscType === "percentage" ? billDiscNum > 100 : billDiscNum > subtotal + 0.005))
      return showAlert("Discount", "Check the discount on the bill.");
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
              quantity: base(l).qty,
              unit_cost: base(l).cost,
              free_quantity: num(l.free) || 0,
              discount_type: l.discType,
              discount_value: num(l.discValue) || 0,
              ...batchOf(l),
              ...(l.unit_type !== "pack" && l.newSelling.trim() !== "" && num(l.newSelling) >= 0
                ? { new_selling_price: num(l.newSelling) }
                : {}),
            }
          : {
              new_product: {
                name: l.name,
                unit_type: l.unit_type,
                unit: l.unit,
                selling_price: num(l.sell),
                ...(l.unit_type === "pack" ? { pack_size: num(l.packSize), pack_price: num(l.packSell) } : {}),
              },
              quantity: base(l).qty,
              unit_cost: base(l).cost,
              free_quantity: num(l.free) || 0,
              discount_type: l.discType,
              discount_value: num(l.discValue) || 0,
              ...batchOf(l),
            },
      ),
      p_amount_paid: round(paidNum),
      p_payment_method: method,
      p_notes: notes.trim() || null,
      p_discount_type: billDiscType,
      p_discount_value: billDiscNum,
    });
    setSaving(false);
    if (error) return showAlert("Error", error.message);
    const result = data as { purchase_id: string; purchase_number: string; total: number; supplier_id: string | null };
    // New pack prices: the single-unit price moves by the same share.
    for (const l of lines) {
      if (l.unit_type !== "pack" || !l.product_id || l.newSelling.trim() === "" || !(num(l.newSelling) >= 0)) continue;
      const newPack = round(num(l.newSelling));
      const single = l.packPrice && l.sellingPrice != null ? round((l.sellingPrice * newPack) / l.packPrice) : null;
      const { error: priceError } = await supabase
        .from("products")
        .update({ pack_price: newPack, ...(single != null ? { selling_price: single } : {}) })
        .eq("id", l.product_id);
      if (priceError) showAlert("Price not changed", `${l.name}: ${priceError.message}`);
    }
    if (payBy !== "none" && total - paidNum > 0.005) {
      const d = new Date();
      d.setDate(d.getDate() + parseInt(payBy, 10));
      const iso = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
      await supabase.rpc("set_purchase_due_date", { p_purchase_id: result.purchase_id, p_due_date: iso });
    }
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
        <Text style={{ fontSize: 22, fontWeight: "600", color: theme.colors.text }}>{stockOn ? "Stock received" : "Purchase saved"}</Text>
        <Text style={formStyles.muted}>
          {done.number} · {formatCurrency(done.total)}
        </Text>
        <Text style={[formStyles.muted, { textAlign: "center" }]}>{stockOn ? "Stock and cost prices are updated." : "Cost prices are updated."}</Text>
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
        const isPack = l.unit_type === "pack";
        const b = base(l);
        const listCost = b.cost;
        const { net: lineTotal } = lineNet(l);
        const real = effectiveCost(l);
        const hasDeal = (num(l.free) || 0) > 0 || (num(l.discValue) || 0) > 0 || billDiscount > 0;
        const cost = hasDeal ? real : listCost;
        // Pack items are priced and costed per full pack; others per unit.
        const per = isPack && b.size > 0 ? b.size : 1;
        const perLabel = isPack ? "pack" : l.unit_type === "weight" ? (l.unit ?? "kg") : "piece";
        const lineCost = cost * per;
        const curSell = isPack ? l.packPrice : l.sellingPrice;
        const costRose = !!l.product_id && l.lastCost != null && cost > l.lastCost + 0.005;
        const profitNow = l.product_id && curSell != null && cost > 0 ? profitOf(curSell, lineCost) : null;
        const packSuggest = isPack ? suggestPrice(lineCost) : null;
        const singleSuggest = isPack ? suggestPrice(cost) : null;
        // When cost rises, keep the product's old profit share (at least the default).
        const oldShare = curSell != null && l.lastCost ? curSell / (l.lastCost * per) - 1 : 0;
        const suggestedSell = suggestPrice(lineCost, costRose ? Math.max(oldShare, DEFAULT_MARGIN) : DEFAULT_MARGIN);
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
                  value={l.unit_type}
                  onChange={(v) => update(l.key, { unit_type: v, unit: v === "weight" ? "kg" : v === "pack" ? "" : null })}
                />
                {isPack && (
                  <View style={styles.lineRow}>
                    <View style={{ flex: 1 }}>
                      <Text style={formStyles.label}>Unit name (e.g. tablet, egg) *</Text>
                      <TextInput style={[formStyles.input, styles.small]} value={l.unit ?? ""} onChangeText={(v) => update(l.key, { unit: v })} />
                    </View>
                    <View style={{ flex: 1 }}>
                      <Text style={formStyles.label}>Units per pack (e.g. 12) *</Text>
                      <TextInput style={[formStyles.input, styles.small]} keyboardType="number-pad" value={l.packSize} onChangeText={(v) => update(l.key, { packSize: v })} />
                    </View>
                  </View>
                )}
                {l.unit_type === "weight" && (
                  <SegmentedControl
                    options={WEIGHT_UNITS}
                    value={(l.unit ?? "kg") as (typeof WEIGHT_UNIT_OPTIONS)[number]}
                    onChange={(v) => update(l.key, { unit: v })}
                  />
                )}
              </View>
            )}

            {isPack && l.product_id && (
              <Text style={[formStyles.muted, { marginTop: 4 }]}>{`1 pack = ${l.packSize} ${l.unit ?? ""}`}</Text>
            )}
            <View style={styles.lineRow}>
              <View style={{ flex: 1 }}>
                <Text style={formStyles.label}>
                  {isPack ? "Packs" : l.unit_type === "weight" ? `Quantity (${l.unit ?? "kg"})` : "Quantity"}
                </Text>
                <TextInput style={[formStyles.input, styles.small]} keyboardType="decimal-pad" value={l.qty} onChangeText={(v) => update(l.key, { qty: v })} />
              </View>
              {isPack && (
                <View style={{ flex: 1 }}>
                  <Text style={formStyles.label}>{`Loose ${l.unit || "units"}`}</Text>
                  <TextInput
                    style={[formStyles.input, styles.small]}
                    keyboardType="number-pad"
                    placeholder="0"
                    value={l.loose}
                    onChangeText={(v) => update(l.key, { loose: v })}
                  />
                </View>
              )}
              <View style={{ flex: 1 }}>
                <Text style={formStyles.label}>{isPack ? "Cost per pack (Rs.)" : "Cost per unit (Rs.)"}</Text>
                <TextInput style={[formStyles.input, styles.small]} keyboardType="decimal-pad" value={l.cost} onChangeText={(v) => update(l.key, { cost: v })} />
              </View>
            </View>

            {/* New pack product: pack price and single-unit price. */}
            {!l.product_id && isPack && (
              <View style={styles.lineRow}>
                <View style={{ flex: 1 }}>
                  <Text style={formStyles.label}>Price for a full pack (Rs.) *</Text>
                  <TextInput style={[formStyles.input, styles.small]} keyboardType="decimal-pad" value={l.packSell} onChangeText={(v) => update(l.key, { packSell: v })} />
                  {packSuggest != null && l.packSell.trim() === "" && (
                    <Pressable onPress={() => update(l.key, { packSell: String(packSuggest) })}>
                      <Text style={styles.link}>{`Use ${formatCurrency(packSuggest)} (${Math.round(DEFAULT_MARGIN * 100)}% profit)`}</Text>
                    </Pressable>
                  )}
                </View>
                <View style={{ flex: 1 }}>
                  <Text style={formStyles.label}>{`Price per single ${l.unit || "unit"} (Rs.) *`}</Text>
                  <TextInput style={[formStyles.input, styles.small]} keyboardType="decimal-pad" value={l.sell} onChangeText={(v) => update(l.key, { sell: v })} />
                  {singleSuggest != null && l.sell.trim() === "" && (
                    <Pressable onPress={() => update(l.key, { sell: String(singleSuggest) })}>
                      <Text style={styles.link}>{`Use ${formatCurrency(singleSuggest)}`}</Text>
                    </Pressable>
                  )}
                </View>
              </View>
            )}

            {/* New product: its selling price, with a suggestion from the cost. */}
            {!l.product_id && !isPack && (
              <View>
                <Text style={formStyles.label}>Selling price (Rs.) *</Text>
                <TextInput style={[formStyles.input, styles.small]} keyboardType="decimal-pad" value={l.sell} onChangeText={(v) => update(l.key, { sell: v })} />
                {suggestedSell != null && l.sell.trim() === "" && (
                  <Pressable onPress={() => update(l.key, { sell: String(suggestedSell) })}>
                    <Text style={styles.link}>{`Use ${formatCurrency(suggestedSell)} (${Math.round(DEFAULT_MARGIN * 100)}% profit)`}</Text>
                  </Pressable>
                )}
              </View>
            )}

            {/* Existing product: profit at today's price. */}
            {profitNow && !costRose && profitNow.amount > 0 && (
              <Text style={[styles.profitLine, { color: theme.colors.success }]}>
                {`You sell ${isPack ? "a pack" : "it"} for ${formatCurrency(curSell ?? 0)}: profit ${formatCurrency(profitNow.amount)} per ${perLabel} (${profitNow.percent}%)`}
              </Text>
            )}

            {/* Existing product whose cost went up, or that now sells at a loss: offer a new price. */}
            {!!l.product_id && (costRose || (profitNow != null && profitNow.amount <= 0)) && canEditPrices && (
              <View style={styles.priceNote}>
                <Text style={styles.priceNoteText}>
                  {costRose
                    ? `Cost went up from ${formatCurrency(round((l.lastCost ?? 0) * per))} to ${formatCurrency(round(lineCost))} per ${perLabel}. You sell it for ${formatCurrency(curSell ?? 0)}.`
                    : `You sell it for ${formatCurrency(curSell ?? 0)} per ${perLabel}, which is not more than its cost of ${formatCurrency(round(lineCost))}.`}
                </Text>
                {l.newSelling.trim() === "" ? (
                  <View style={{ flexDirection: "row", gap: 16, marginTop: 6 }}>
                    {suggestedSell != null && (
                      <Pressable onPress={() => update(l.key, { newSelling: String(suggestedSell) })}>
                        <Text style={styles.link}>{`Make it ${formatCurrency(suggestedSell)}`}</Text>
                      </Pressable>
                    )}
                    <Pressable onPress={() => update(l.key, { newSelling: String(curSell ?? "") })}>
                      <Text style={styles.link}>Set my own price</Text>
                    </Pressable>
                  </View>
                ) : (
                  <View style={[styles.lineRow, { alignItems: "center" }]}>
                    <Text style={formStyles.label}>{isPack ? "New price for a full pack" : "New selling price"}</Text>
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

            {trackExpiry && (
              <View style={styles.lineRow}>
                <View style={{ flex: 1 }}>
                  <Text style={formStyles.label}>Batch no.</Text>
                  <TextInput
                    style={[formStyles.input, styles.small]}
                    placeholder="Optional"
                    autoCapitalize="characters"
                    value={l.batchNo}
                    onChangeText={(v) => update(l.key, { batchNo: v })}
                  />
                </View>
                <View style={{ flex: 1 }}>
                  <Text style={formStyles.label}>Expiry (month/year)</Text>
                  <TextInput
                    style={[formStyles.input, styles.small]}
                    placeholder="06/2027"
                    keyboardType="numbers-and-punctuation"
                    value={l.expiry}
                    onChangeText={(v) => update(l.key, { expiry: v })}
                  />
                  <ExpiryHint text={l.expiry} />
                </View>
              </View>
            )}

            {/* Supplier's deal on this line */}
            {l.showDeal ? (
              <View style={styles.deal}>
                <View style={styles.lineRow}>
                  <View style={{ flex: 1 }}>
                    <Text style={formStyles.label}>{isPack ? `Free / bonus (${l.unit || "units"})` : "Free / bonus qty"}</Text>
                    <TextInput
                      style={[formStyles.input, styles.small]}
                      keyboardType="decimal-pad"
                      placeholder="0"
                      value={l.free}
                      onChangeText={(v) => update(l.key, { free: v })}
                    />
                  </View>
                  <View style={{ flex: 1 }}>
                    <Text style={formStyles.label}>Discount on this item</Text>
                    <TextInput
                      style={[formStyles.input, styles.small]}
                      keyboardType="decimal-pad"
                      placeholder="0"
                      value={l.discValue}
                      onChangeText={(v) => update(l.key, { discValue: v })}
                    />
                  </View>
                </View>
                <SegmentedControl options={DISCOUNT_TYPES} value={l.discType} onChange={(v) => update(l.key, { discType: v })} />
              </View>
            ) : (
              <Pressable onPress={() => update(l.key, { showDeal: true })} style={{ marginTop: 6 }}>
                <Text style={styles.link}>+ Discount or free items</Text>
              </Pressable>
            )}

            <View style={[formStyles.rowBetween, { marginTop: 6 }]}>
              <Text style={formStyles.muted}>
                {stockOn && ((num(l.free) || 0) > 0 || isPack) ? `Stock in: ${b.qty + (num(l.free) || 0)}${isPack ? ` ${l.unit ?? ""}` : ""}` : ""}
              </Text>
              <Text style={formStyles.muted}>{formatCurrency(lineTotal)}</Text>
            </View>
            {hasDeal && listCost > 0 && Math.abs(real - listCost) > 0.005 && (
              <Text style={styles.realCost}>{`Real cost per ${perLabel}: ${formatCurrency(Math.round(real * per * 100) / 100)}`}</Text>
            )}
          </View>
        );
      })}

      {/* 3. Discount on the whole bill */}
      {lines.length > 0 && (
        <>
          <Text style={formStyles.sectionTitle}>Supplier discount on the bill</Text>
          <View style={styles.lineRow}>
            <TextInput
              style={[formStyles.input, { flex: 1 }]}
              keyboardType="decimal-pad"
              placeholder="0"
              value={billDiscValue}
              onChangeText={setBillDiscValue}
            />
            <View style={{ width: 140 }}>
              <SegmentedControl options={DISCOUNT_TYPES} value={billDiscType} onChange={setBillDiscType} />
            </View>
          </View>
        </>
      )}

      {/* 4. Payment */}
      <View style={[formStyles.card, { marginTop: theme.spacing.md, gap: 4 }]}>
        {(lineDiscounts > 0 || billDiscount > 0) && (
          <>
            <View style={formStyles.rowBetween}>
              <Text style={formStyles.muted}>Items</Text>
              <Text style={formStyles.muted}>{formatCurrency(itemsGross)}</Text>
            </View>
            <View style={formStyles.rowBetween}>
              <Text style={formStyles.muted}>Discount</Text>
              <Text style={{ color: theme.colors.success }}>{`- ${formatCurrency(lineDiscounts + billDiscount)}`}</Text>
            </View>
          </>
        )}
        <View style={formStyles.rowBetween}>
          <Text style={formStyles.muted}>Bill total</Text>
          <Text style={formStyles.big}>{formatCurrency(total)}</Text>
        </View>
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
        <>
          <Text style={formStyles.hint}>{`${formatCurrency(total - paidNum)} will be added to what you owe this supplier.`}</Text>
          <Text style={formStyles.label}>Pay the rest by</Text>
          <SegmentedControl
            options={[
              { label: "No date", value: "none" },
              { label: "7 days", value: "7" },
              { label: "15 days", value: "15" },
              { label: "30 days", value: "30" },
            ]}
            value={payBy}
            onChange={setPayBy}
          />
        </>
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
        title={!isConnected ? "No Internet — Can't Save" : saving ? "Saving..." : (stockOn ? "Save — stock received" : "Save purchase")}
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
  profitLine: { fontSize: 12, fontWeight: "600", marginTop: 6 },
  priceNote: { backgroundColor: "#FEF3C7", borderRadius: 8, padding: 10, marginTop: 8 },
  priceNoteText: { color: "#92400E", fontSize: 13 },
  deal: { marginTop: 8, paddingTop: 8, borderTopWidth: 1, borderTopColor: theme.colors.raised },
  realCost: { color: theme.colors.success, fontSize: 13, marginTop: 4 },
});
