import { useFocusEffect, useLocalSearchParams, useRouter } from "expo-router";
import { useCallback, useState } from "react";
import { Linking, ScrollView, View } from "react-native";
import { Text } from "../../../../src/components/translated";
import { supabase } from "../../../../src/lib/supabase";
import { showAlert } from "../../../../src/lib/alert";
import { useBusiness } from "../../../../src/hooks/useBusiness";
import { useSubscription } from "../../../../src/hooks/useSubscription";
import { can } from "../../../../src/lib/permissions";
import { formatCurrency } from "../../../../src/lib/currency";
import { formatQuantity, UnitType } from "../../../../src/lib/units";
import { formStyles } from "../../../../src/lib/formStyles";
import { monoFont } from "../../../../src/lib/fonts";
import { theme } from "../../../../src/lib/theme";
import { Button } from "../../../../src/components/button";
import { ListRow, StatusPill, listStyles } from "../../../../src/components/list-table";

type Item = {
  id: string;
  quantity: number;
  free_quantity: number;
  unit_cost: number;
  list_unit_cost: number | null;
  subtotal: number;
  discount_amount: number;
  products: { name: string; unit_type: UnitType; unit: string | null; pack_size: number | null; pack_price: number | null } | null;
};
type Purchase = {
  id: string;
  purchase_number: string;
  subtotal: number | null;
  discount_amount: number;
  total: number;
  amount_paid: number;
  payment_method: string;
  notes: string | null;
  status: string;
  kind?: string;
  cancel_refunded?: boolean | null;
  created_at: string;
  supplier_id: string | null;
  suppliers: { name: string; phone: string | null } | null;
};

export default function PurchaseDetail() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { business, permissions } = useBusiness();
  // Without the Stock module stock isn't counted, so it isn't mentioned.
  const stockOn = useSubscription().hasModule("stock");
  const router = useRouter();
  const [p, setP] = useState<Purchase | null>(null);
  const [items, setItems] = useState<Item[]>([]);
  const [busy, setBusy] = useState(false);
  const [dueLeft, setDueLeft] = useState<number | null>(null);

  const businessId = business?.id;
  const load = useCallback(async () => {
    if (!id || !businessId) return;
    const [head, lines, dues] = await Promise.all([
      supabase
        .from("purchases")
        .select("id, purchase_number, subtotal, discount_amount, total, amount_paid, payment_method, notes, status, kind, cancel_refunded, created_at, supplier_id, suppliers(name, phone)")
        .eq("id", id)
        .maybeSingle(),
      supabase
        .from("purchase_items")
        .select("id, quantity, free_quantity, unit_cost, list_unit_cost, subtotal, discount_amount, products(name, unit_type, unit, pack_size, pack_price)")
        .eq("purchase_id", id),
      supabase.rpc("get_purchase_dues", { p_business_id: businessId }),
    ]);
    setP((head.data as any) ?? null);
    setItems((lines.data as any) ?? []);
    const row = ((dues.data as { purchase_id: string; due_left: number }[] | null) ?? []).find((d) => d.purchase_id === id);
    setDueLeft(row ? Number(row.due_left) : null);
  }, [id, businessId]);

  useFocusEffect(
    useCallback(() => {
      load();
    }, [load]),
  );

  if (!p) {
    return (
      <View style={formStyles.centered}>
        <Text style={formStyles.muted}>Loading...</Text>
      </View>
    );
  }

  const cancelled = p.status === "cancelled";
  // After payments made on the supplier's page, oldest bill first.
  const due = dueLeft ?? Number(p.total) - Number(p.amount_paid);
  const paid = Number(p.amount_paid);

  async function doCancel(moneyBack: boolean) {
    setBusy(true);
    const { error } = await supabase.rpc("cancel_purchase", { p_purchase_id: p!.id, p_money_back: moneyBack });
    setBusy(false);
    if (error) return showAlert("Error", error.message);
    load();
  }

  function cancel() {
    // Money paid for this bill either came back, or the supplier keeps it and
    // owes it to you (it shows on their khata).
    if (paid > 0 && p!.supplier_id) {
      showAlert(
        "Cancel this purchase?",
        `${stockOn ? "Its stock is taken back out. " : ""}You paid ${formatCurrency(paid)} for it. Did the supplier give that money back?`,
        [
          { text: "Keep", style: "cancel" },
          { text: "Yes, money back", onPress: () => doCancel(true) },
          { text: "No, supplier owes me", style: "destructive", onPress: () => doCancel(false) },
        ],
      );
      return;
    }
    showAlert(
      "Cancel this purchase?",
      stockOn
        ? "Its stock is taken back out, cost prices go back to what they were, and it is removed from the supplier's khata."
        : "It is removed from the supplier's khata.",
      [
        { text: "Keep", style: "cancel" },
        { text: "Cancel purchase", style: "destructive", onPress: () => doCancel(true) },
      ],
    );
  }

  function share() {
    const lines = [
      `*${business?.name ?? ""}* — ${p!.purchase_number}`,
      `${new Date(p!.created_at).toLocaleDateString()} · ${p!.suppliers?.name ?? "No supplier"}`,
      ...items.map(
        (i) =>
          `${i.products?.name ?? ""}: ${formatQuantity(Number(i.quantity) - Number(i.free_quantity), i.products ?? { unit_type: "each", unit: null, pack_size: null, pack_price: null })}` +
          (Number(i.free_quantity) > 0 ? ` + ${i.free_quantity} free` : "") +
          ` = ${formatCurrency(i.subtotal)}`,
      ),
      Number(p!.discount_amount) > 0 ? `Discount: -${formatCurrency(p!.discount_amount)}` : null,
      `Total: ${formatCurrency(p!.total)}`,
      `Paid: ${formatCurrency(p!.amount_paid)}`,
    ].filter(Boolean);
    Linking.openURL(`https://wa.me/?text=${encodeURIComponent(lines.join("\n"))}`);
  }

  return (
    <ScrollView contentContainerStyle={formStyles.container}>
      <View style={formStyles.rowBetween}>
        <Text style={{ fontSize: 20, fontWeight: "600", color: theme.colors.text, fontFamily: monoFont }}>{p.kind === "opening_balance" ? "Old balance" : p.purchase_number}</Text>
        {cancelled ? <StatusPill tone="muted" label="Cancelled" /> : due > 0.005 ? <StatusPill tone="warning" label={`Due ${formatCurrency(due)}`} /> : <StatusPill tone="success" label="Paid" />}
      </View>
      <Text style={formStyles.muted}>
        {new Date(p.created_at).toLocaleString()} · {p.suppliers?.name ?? "No supplier"}
      </Text>

      <Text style={formStyles.sectionTitle}>Items</Text>
      <View style={listStyles.card}>
        {items.map((i) => {
          const info = i.products ?? { unit_type: "each" as UnitType, unit: null, pack_size: null, pack_price: null };
          const paidQty = Number(i.quantity) - Number(i.free_quantity);
          // Pack items show cost for a full pack.
          const per = info.unit_type === "pack" && Number(info.pack_size) > 0 ? Number(info.pack_size) : 1;
          return (
            <ListRow key={i.id}>
              <View style={{ flex: 1, minWidth: 0 }}>
                <Text style={listStyles.primary}>{i.products?.name ?? "—"}</Text>
                <Text style={listStyles.secondary}>
                  {formatQuantity(paidQty, info)}
                  {Number(i.free_quantity) > 0 ? ` + ${i.free_quantity} free` : ""}
                  {i.list_unit_cost != null ? ` · bill ${formatCurrency(Math.round(Number(i.list_unit_cost) * per * 100) / 100)}` : ""}
                  {` · real ${formatCurrency(Math.round(Number(i.unit_cost) * per * 100) / 100)} ${per > 1 ? "per pack" : "each"}`}
                </Text>
              </View>
              <View style={{ alignItems: "flex-end" }}>
                <Text style={listStyles.amount}>{formatCurrency(i.subtotal)}</Text>
                {Number(i.discount_amount) > 0 && <Text style={listStyles.secondary}>{`-${formatCurrency(i.discount_amount)} off`}</Text>}
              </View>
            </ListRow>
          );
        })}
      </View>

      <View style={[formStyles.card, { marginTop: theme.spacing.md, gap: 6 }]}>
        {p.subtotal != null && Number(p.discount_amount) > 0 && (
          <>
            <View style={formStyles.rowBetween}>
              <Text style={formStyles.muted}>Items</Text>
              <Text style={formStyles.muted}>{formatCurrency(p.subtotal)}</Text>
            </View>
            <View style={formStyles.rowBetween}>
              <Text style={formStyles.muted}>Bill discount</Text>
              <Text style={{ color: theme.colors.success }}>{`- ${formatCurrency(p.discount_amount)}`}</Text>
            </View>
          </>
        )}
        <View style={formStyles.rowBetween}>
          <Text style={formStyles.muted}>Bill total</Text>
          <Text style={formStyles.big}>{formatCurrency(p.total)}</Text>
        </View>
        <View style={formStyles.rowBetween}>
          <Text style={formStyles.muted}>Paid at the time</Text>
          <Text>{formatCurrency(p.amount_paid)}</Text>
        </View>
        {cancelled && paid > 0 && p.cancel_refunded != null && (
          <Text style={formStyles.hint}>
            {p.cancel_refunded ? "The supplier gave this money back." : "The supplier kept this money. It is on their khata as money they owe you."}
          </Text>
        )}
      </View>
      {p.notes ? <Text style={formStyles.hint}>{p.notes}</Text> : null}

      <Button title="Share on WhatsApp" variant="outline" onPress={share} style={{ marginBottom: theme.spacing.sm }} />
      {p.supplier_id && (
        <Button
          title="Supplier's khata"
          variant="outline"
          onPress={() => router.push(`/(app)/more/purchases/supplier/${p.supplier_id}`)}
          style={{ marginBottom: theme.spacing.sm }}
        />
      )}
      {!cancelled && can(permissions, "purchases", "add") && (
        // Quiet and apart from the everyday buttons: it undoes the whole purchase.
        <Button
          title={busy ? "Cancelling..." : "Cancel purchase"}
          variant="outline"
          style={{ borderColor: theme.colors.error, marginTop: theme.spacing.xl }}
          textStyle={{ color: theme.colors.error }}
          onPress={cancel}
          loading={busy}
        />
      )}
    </ScrollView>
  );
}
