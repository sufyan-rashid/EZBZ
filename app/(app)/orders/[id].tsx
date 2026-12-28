import { useCallback, useState } from "react";
import { View, StyleSheet, ScrollView, Pressable } from "react-native";
import { Text, TextInput } from "../../../src/components/translated";
import { useLocalSearchParams, useFocusEffect, useRouter } from "expo-router";
import { Linking } from "react-native";
import { normalizePakistaniPhone } from "../../../src/lib/whatsapp";
import { supabase } from "../../../src/lib/supabase";
import { showAlert } from "../../../src/lib/alert";
import { useBusiness } from "../../../src/hooks/useBusiness";
import { useSubscription } from "../../../src/hooks/useSubscription";
import { generateAndShareInvoice, InvoiceFormat, PAYMENT_METHOD_LABELS } from "../../../src/lib/invoice";
import { can } from "../../../src/lib/permissions";
import { formatQuantity, UnitType } from "../../../src/lib/units";
import { formatCurrency, exceedsAmount } from "../../../src/lib/currency";
import { Button } from "../../../src/components/button";
import { theme } from "../../../src/lib/theme";

type OrderItem = {
  id: string;
  quantity: number;
  returned_quantity: number;
  unit_price: number;
  subtotal: number;
  // Lines of a typed bill have a description and no product.
  description: string | null;
  products: { name: string; unit_type: UnitType; unit: string | null; pack_size: number | null } | null;
};
type OrderDetailData = {
  id: string;
  order_number: string;
  status: string;
  subtotal: number;
  discount: number;
  total: number;
  amount_paid: number;
  credited_amount: number;
  payment_method: string;
  notes: string | null;
  bill_to: string | null;
  created_at: string;
  customers: { name: string; phone: string | null } | null;
  creator: { full_name: string } | null;
  canceller: { full_name: string } | null;
};

export default function OrderDetail() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { business, permissions } = useBusiness();
  // Without the Stock module stock isn't counted, so it isn't mentioned.
  const stockOn = useSubscription().hasModule("stock");
  const router = useRouter();
  const [order, setOrder] = useState<OrderDetailData | null>(null);
  const [items, setItems] = useState<OrderItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [paymentAmount, setPaymentAmount] = useState("");
  const [recordingPayment, setRecordingPayment] = useState(false);
  const [printing, setPrinting] = useState(false);
  const [cancelling, setCancelling] = useState(false);

  const load = useCallback(async () => {
    const { data: orderData, error: orderError } = await supabase
      .from("orders")
      .select(
        "id, order_number, status, subtotal, discount, total, amount_paid, credited_amount, payment_method, notes, bill_to, created_at, customers(name, phone), creator:profiles!created_by(full_name), canceller:profiles!cancelled_by(full_name)",
      )
      .eq("id", id)
      .maybeSingle();
    if (orderError) console.log("Error fetching order:", orderError.message);
    setOrder(orderData as any);

    const { data: itemsData, error: itemsError } = await supabase
      .from("order_items")
      .select("id, quantity, returned_quantity, unit_price, subtotal, description, products(name, unit_type, unit, pack_size)")
      .eq("order_id", id);
    if (itemsError) console.log("Error fetching order items:", itemsError.message);
    setItems((itemsData as any) ?? []);
    setLoading(false);
  }, [id]);

  useFocusEffect(
    useCallback(() => {
      load();
    }, [load]),
  );

  const credited = order ? Number(order.credited_amount ?? 0) : 0;
  const due = order ? Math.max(0, order.total - order.amount_paid - credited) : 0;
  // An udhaar entry typed on the khata, not a sale.
  const isUdhaar = !!order?.order_number.startsWith("OB-");
  const hasReturns = credited > 0 || items.some((i) => Number(i.returned_quantity) > 0);
  // Typed bill lines have no product, so they can't go back into stock.
  const canReturnMore = items.some((i) => i.products && Number(i.quantity) - Number(i.returned_quantity ?? 0) > 0);
  const itemName = (i: OrderItem) => i.products?.name ?? i.description ?? "Product";
  const customerName = order?.customers?.name ?? order?.bill_to ?? null;

  function shareBill() {
    if (!order) return;
    const o = order as any;
    const lines = [
      `*${business?.name ?? ""}*`,
      `Bill ${o.order_number} · ${new Date(o.created_at).toLocaleDateString()}`,
      "",
      ...items.map(
        (i: any) =>
          `${itemName(i)} × ${formatQuantity(Number(i.quantity), i.products ?? { unit_type: "each", unit: null, pack_size: null, pack_price: null })} = ${formatCurrency(i.subtotal)}`,
      ),
      "",
      Number(o.discount) > 0 ? `Discount: -${formatCurrency(o.discount)}` : null,
      `Total: ${formatCurrency(o.total)}`,
      `Paid: ${formatCurrency(o.amount_paid)}`,
      "Shukriya!",
    ].filter((l) => l !== null);
    const text = encodeURIComponent(lines.join("\n"));
    const phone = o.customers?.phone ? normalizePakistaniPhone(o.customers.phone) : null;
    Linking.openURL(phone ? `https://wa.me/${phone}?text=${text}` : `https://wa.me/?text=${text}`);
  }

  async function handleRecordPayment() {
    if (!order) return;
    const amount = parseFloat(paymentAmount);
    if (isNaN(amount) || amount <= 0) {
      showAlert("Invalid amount", "Enter a payment amount greater than 0.");
      return;
    }
    if (exceedsAmount(amount, due)) {
      showAlert("Too much", `This order only has ${formatCurrency(due)} outstanding.`);
      return;
    }
    setRecordingPayment(true);
    const { error } = await supabase.rpc("app_record_order_payment", {
      p_order_id: order.id,
      p_amount: amount,
    });
    setRecordingPayment(false);
    if (error) {
      showAlert("Error", error.message);
      return;
    }
    setPaymentAmount("");
    load();
  }

  function handleCancelOrder() {
    if (!order) return;
    showAlert(
      isUdhaar ? "Remove this udhaar?" : "Cancel this order?",
      isUdhaar
        ? order.amount_paid > 0
          ? `It comes off their khata. The ${formatCurrency(order.amount_paid)} they already paid against it goes to their other udhaar, or stays with you as their advance. This cannot be undone.`
          : "It comes off their khata. This cannot be undone."
        : // A typed bill has no stock to put back.
          items.every((i) => !i.products)
        ? order.amount_paid > 0
          ? `The ${formatCurrency(order.amount_paid)} collected will be recorded as refunded to the customer. This cannot be undone.`
          : "This bill will be cancelled. This cannot be undone."
        : order.amount_paid > 0
          ? stockOn
            ? `Stock will be restored for every item, and the ${formatCurrency(order.amount_paid)} collected will be recorded as refunded to the customer. This cannot be undone.`
            : `The ${formatCurrency(order.amount_paid)} collected will be recorded as refunded to the customer. This cannot be undone.`
          : stockOn
            ? "Stock will be restored for every item. This cannot be undone."
            : "This order will be cancelled. This cannot be undone.",
      [
        { text: "No", style: "cancel" },
        {
          text: isUdhaar ? "Remove" : "Cancel Order",
          style: "destructive",
          onPress: async () => {
            setCancelling(true);
            const { error } = await supabase.rpc("app_cancel_order", {
              p_order_id: order.id,
              p_reason: "Cancelled by staff",
            });
            setCancelling(false);
            if (error) {
              showAlert("Error", error.message);
              return;
            }
            load();
          },
        },
      ],
    );
  }

  async function handlePrint(format: InvoiceFormat) {
    if (!order || !business) return;
    setPrinting(true);
    try {
      await generateAndShareInvoice(
        { name: business.name, phone: business.phone, address: business.address, logo_url: business.logo_url },
        order.customers
          ? { name: order.customers.name, phone: order.customers.phone }
          : order.bill_to
            ? { name: order.bill_to, phone: null }
            : null,
        {
          order_number: order.order_number,
          created_at: order.created_at,
          subtotal: order.subtotal,
          discount: order.discount,
          total: order.total,
          amount_paid: order.amount_paid,
          credited_amount: credited,
          cashier_name: order.creator?.full_name ?? null,
        },
        items.map((item) => ({
          name: itemName(item),
          quantity: item.quantity,
          unit_price: item.unit_price,
          subtotal: item.subtotal,
          unit_type: item.products?.unit_type,
          unit: item.products?.unit,
          pack_size: item.products?.pack_size,
        })),
        format,
      );
    } catch (e: any) {
      showAlert("Error", e?.message ?? "Could not generate invoice.");
    }
    setPrinting(false);
  }

  if (loading || !order) {
    return (
      <View style={styles.centered}>
        <Text style={{ color: theme.colors.muted }}>Loading...</Text>
      </View>
    );
  }

  return (
    <ScrollView contentContainerStyle={styles.container}>
      <Text style={styles.orderNumber}>{isUdhaar ? (order.notes ?? "Udhaar") : order.order_number}</Text>
      <Text
        style={[
          styles.status,
          order.status === "cancelled" && { color: theme.colors.error },
        ]}
      >
        Status: {order.status}
      </Text>
      <Text style={styles.customer}>Customer: {customerName ?? "Walk-in"}</Text>
      <Text style={styles.date}>{new Date(order.created_at).toLocaleString()}</Text>
      {order.creator?.full_name && (
        <Text style={styles.meta}>Created by {order.creator.full_name}</Text>
      )}
      {order.status === "cancelled" && order.canceller?.full_name && (
        <Text style={[styles.meta, { color: theme.colors.error }]}>
          Cancelled by {order.canceller.full_name}
        </Text>
      )}

      {!isUdhaar && <Text style={styles.sectionTitle}>Items</Text>}
      {!isUdhaar && items.map((item) => {
        const netQuantity = item.quantity - item.returned_quantity;
        const netSubtotal = netQuantity * item.unit_price;
        return (
          <View key={item.id} style={styles.itemRow}>
            <View>
              <Text style={styles.itemName}>
                {itemName(item)} ×{" "}
                {item.products && item.products.unit_type !== "each"
                  ? formatQuantity(item.quantity, {
                      unit_type: item.products.unit_type,
                      unit: item.products.unit,
                      pack_size: item.products.pack_size,
                      pack_price: null,
                    })
                  : item.quantity}
              </Text>
              {item.returned_quantity > 0 && (
                <Text style={styles.itemReturned}>{item.returned_quantity} returned</Text>
              )}
            </View>
            <Text style={styles.itemSubtotal}>{formatCurrency(netSubtotal)}</Text>
          </View>
        );
      })}

      <View style={styles.summary}>
        {!isUdhaar && (
        <>
        <View style={styles.summaryRow}>
          <Text style={styles.summaryLabel}>Subtotal</Text>
          <Text style={styles.summaryValue}>{formatCurrency(order.subtotal)}</Text>
        </View>
        <View style={styles.summaryRow}>
          <Text style={styles.summaryLabel}>Discount</Text>
          <Text style={styles.summaryValue}>{formatCurrency(order.discount)}</Text>
        </View>
        </>
        )}
        <View style={styles.summaryRow}>
          <Text style={styles.summaryLabelBold}>{isUdhaar ? "Udhaar" : "Total"}</Text>
          <Text style={styles.summaryValueBold}>{formatCurrency(order.total)}</Text>
        </View>
        {!isUdhaar && (
        <View style={styles.summaryRow}>
          <Text style={styles.summaryLabel}>Payment Method</Text>
          <Text style={styles.summaryValue}>{PAYMENT_METHOD_LABELS[order.payment_method] ?? order.payment_method}</Text>
        </View>
        )}
        <View style={styles.summaryRow}>
          <Text style={styles.summaryLabel}>Paid</Text>
          <Text style={styles.summaryValue}>{formatCurrency(order.amount_paid)}</Text>
        </View>
        {credited > 0 && (
          <View style={styles.summaryRow}>
            <Text style={styles.summaryLabel}>Return Credit</Text>
            <Text style={styles.summaryValue}>{formatCurrency(credited)}</Text>
          </View>
        )}
        {due > 0 && (
          <View style={styles.summaryRow}>
            <Text style={[styles.summaryLabel, { color: theme.colors.warning }]}>Due</Text>
            <Text style={[styles.summaryValue, { color: theme.colors.warning, fontWeight: "700" }]}>
              {formatCurrency(due)}
            </Text>
          </View>
        )}
      </View>

      {due > 0 && order.status !== "cancelled" && can(permissions, "orders", "edit") && (
        <View style={styles.paymentSection}>
          <Text style={styles.sectionTitle}>{`Udhaar left: ${formatCurrency(due)}`}</Text>
          <Pressable onPress={() => setPaymentAmount(String(due))} hitSlop={6} style={{ marginBottom: theme.spacing.sm }}>
            <Text style={styles.fullLink}>{`Paid all: ${formatCurrency(due)}`}</Text>
          </Pressable>
          <View style={styles.paymentRow}>
            <TextInput
              style={[styles.input, { flex: 1, marginRight: theme.spacing.sm, fontSize: 18 }]}
              placeholder="Amount received (Rs.)"
              keyboardType="decimal-pad"
              value={paymentAmount}
              onChangeText={setPaymentAmount}
            />
            <Button
              title={recordingPayment ? "Saving..." : "Save"}
              loading={recordingPayment}
              onPress={handleRecordPayment}
            />
          </View>
        </View>
      )}
      {order.notes && !isUdhaar ? <Text style={styles.notes}>Notes: {order.notes}</Text> : null}

      {!isUdhaar && (
      <>
      {/* One print button that asks the size, instead of two look-alike buttons. */}
      <View style={{ flexDirection: "row", gap: theme.spacing.sm, marginTop: theme.spacing.lg }}>
        <Button title="WhatsApp bill" onPress={shareBill} style={{ flex: 1, backgroundColor: "#25D366" }} />
        <Button
          title="Print bill"
          variant="outline"
          loading={printing}
          style={{ flex: 1 }}
          onPress={() =>
            showAlert("Print bill", "Which size?", [
              { text: "Small (thermal)", onPress: () => handlePrint("thermal") },
              { text: "Full page (A4)", onPress: () => handlePrint("a4") },
              { text: "Cancel", style: "cancel" },
            ])
          }
        />
      </View>
      </>
      )}
      {order.status === "completed" && canReturnMore && can(permissions, "returns", "add") && (
        <Button
          title="Return items"
          variant="outline"
          onPress={() => router.push({ pathname: "/(app)/more/returns/new", params: { order: String(id) } })}
          style={{ marginTop: theme.spacing.sm }}
        />
      )}

      {order.status === "completed" && !hasReturns && can(permissions, "orders", "delete") && (
        <Button
          title={isUdhaar ? "Remove this udhaar" : "Cancel Order"}
          variant="outline"
          style={{ borderColor: theme.colors.error, marginTop: theme.spacing.xl }}
          textStyle={{ color: theme.colors.error }}
          loading={cancelling}
          onPress={handleCancelOrder}
        />
      )}

    </ScrollView>
  );
}

const styles = StyleSheet.create({
  container: { padding: theme.spacing.lg, backgroundColor: theme.colors.background },
  centered: {
    flex: 1,
    justifyContent: "center",
    alignItems: "center",
    backgroundColor: theme.colors.background,
  },
  orderNumber: { fontSize: 22, fontWeight: "700", color: theme.colors.text },
  status: { color: theme.colors.secondary, fontWeight: "600", marginTop: theme.spacing.xs, textTransform: "capitalize" },
  customer: { color: theme.colors.text, marginTop: theme.spacing.sm },
  date: { color: theme.colors.muted, fontSize: 12, marginTop: 2 },
  meta: { color: theme.colors.muted, fontSize: 12, marginTop: 2, marginBottom: theme.spacing.md },
  sectionTitle: { fontSize: 16, fontWeight: "700", color: theme.colors.text, marginBottom: theme.spacing.sm },
  fullLink: { color: theme.colors.primary, fontWeight: "600", fontSize: 14 },
  itemRow: {
    flexDirection: "row",
    justifyContent: "space-between",
    paddingVertical: theme.spacing.xs,
    borderBottomWidth: 1,
    borderBottomColor: theme.colors.border,
  },
  itemName: { color: theme.colors.text },
  itemReturned: { color: theme.colors.warning, fontSize: 11, marginTop: 2 },
  itemSubtotal: { color: theme.colors.text, fontWeight: "600" },
  summary: {
    backgroundColor: theme.colors.surface,
    borderRadius: theme.radius.md,
    borderWidth: 1,
    borderColor: theme.colors.border,
    padding: theme.spacing.md,
    marginTop: theme.spacing.md,
  },
  summaryRow: { flexDirection: "row", justifyContent: "space-between", marginBottom: theme.spacing.xs },
  summaryLabel: { color: theme.colors.muted },
  summaryValue: { color: theme.colors.text },
  summaryLabelBold: { color: theme.colors.text, fontWeight: "700", fontSize: 16 },
  summaryValueBold: { color: theme.colors.text, fontWeight: "700", fontSize: 18 },
  notes: { color: theme.colors.muted, marginTop: theme.spacing.md },
  paymentSection: { marginTop: theme.spacing.xl },
  paymentRow: { flexDirection: "row", alignItems: "center" },
  input: {
    borderWidth: 1,
    borderColor: theme.colors.border,
    borderRadius: theme.radius.md,
    padding: theme.spacing.md,
    backgroundColor: theme.colors.surface,
  },
});
