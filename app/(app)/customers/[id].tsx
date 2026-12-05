import { useCallback, useState } from "react";
import { View, Pressable, StyleSheet, ScrollView } from "react-native";
import { Text, TextInput } from "../../../src/components/translated";
import { useLocalSearchParams, useRouter, useFocusEffect } from "expo-router";
import { supabase } from "../../../src/lib/supabase";
import { showAlert } from "../../../src/lib/alert";
import { useAuth } from "../../../src/hooks/useAuth";
import { useBusiness } from "../../../src/hooks/useBusiness";
import { useNetwork } from "../../../src/hooks/useNetwork";
import { useOfflineSync } from "../../../src/hooks/useOfflineSync";
import { addPendingCustomerPayment, getQueuedPaymentTotalForCustomer } from "../../../src/lib/offlineQueue";
import { generateCustomerStatement, InvoiceFormat } from "../../../src/lib/invoice";
import { openWhatsApp } from "../../../src/lib/whatsapp";
import { can, getSalesRules } from "../../../src/lib/permissions";
import { formatCurrency, exceedsAmount } from "../../../src/lib/currency";
import { Button } from "../../../src/components/button";
import { SegmentedControl } from "../../../src/components/segmented-control";
import { theme } from "../../../src/lib/theme";

type Order = {
  id: string;
  order_number: string;
  status: string;
  total: number;
  amount_paid: number;
  credited_amount: number;
  created_at: string;
};

function orderDue(o: Order): number {
  return Math.max(0, Number(o.total) - Number(o.amount_paid) - Number(o.credited_amount ?? 0));
}

export default function CustomerProfile() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const router = useRouter();
  const { session } = useAuth();
  const { business, permissions, role } = useBusiness();
  const { isConnected } = useNetwork();
  const { refresh: refreshOfflineSync } = useOfflineSync();
  const canEdit = can(permissions, "customers", "edit");
  const canDelete = can(permissions, "customers", "delete");
  const [name, setName] = useState("");
  const [phone, setPhone] = useState("");
  const [email, setEmail] = useState("");
  const [address, setAddress] = useState("");
  const [notes, setNotes] = useState("");
  const [creditLimit, setCreditLimit] = useState("");
  const [orders, setOrders] = useState<Order[]>([]);
  // Khata: every sale, payment and return credit in date order with the
  // running balance, like a paper ledger.
  const [ledger, setLedger] = useState<{ key: string; at: string; label: string; debit: number; credit: number; balance: number }[]>([]);
  const [view, setView] = useState<"khata" | "orders">("khata");
  const [returnedTotal, setReturnedTotal] = useState(0);
  const [loading, setLoading] = useState(false);
  const [loadingData, setLoadingData] = useState(true);
  const [paymentAmount, setPaymentAmount] = useState("");
  const [recordingPayment, setRecordingPayment] = useState(false);
  const [sharingStatement, setSharingStatement] = useState(false);

  const load = useCallback(async () => {
    const { data, error } = await supabase.from("customers").select("*").eq("id", id).maybeSingle();
    if (error) console.log("Error fetching customer:", error.message);
    if (data) {
      setName(data.name);
      setPhone(data.phone ?? "");
      setEmail(data.email ?? "");
      setAddress(data.address ?? "");
      setNotes(data.notes ?? "");
      setCreditLimit(data.credit_limit != null ? String(data.credit_limit) : "");
    }
    const { data: orderData, error: ordersError } = await supabase
      .from("orders")
      .select("id, order_number, status, total, amount_paid, credited_amount, created_at")
      .eq("customer_id", id)
      .order("created_at", { ascending: false });
    if (ordersError) console.log("Error fetching customer orders:", ordersError.message);
    setOrders(orderData ?? []);
    const { data: returnData, error: returnsError } = await supabase
      .from("returns")
      .select("net_amount")
      .eq("customer_id", id);
    if (returnsError) console.log("Error fetching customer returns:", returnsError.message);
    setReturnedTotal((returnData ?? []).reduce((sum, r) => sum + Number(r.net_amount), 0));

    const live = (orderData ?? []).filter((o: any) => o.status === "completed");
    const liveIds = new Set(live.map((o: any) => o.id));
    const [{ data: pays }, { data: credits }] = await Promise.all([
      supabase.from("order_payments").select("id, order_id, amount, payment_method, received_at").eq("customer_id", id),
      supabase.from("returns").select("id, return_number, credit_applied, created_at").eq("customer_id", id),
    ]);
    const rows = [
      ...live.map((o: any) => ({ key: "o" + o.id, at: o.created_at, label: `Sale ${o.order_number}`, debit: Number(o.total), credit: 0 })),
      ...((pays as any[]) ?? [])
        .filter((x) => liveIds.has(x.order_id))
        .map((x) => ({ key: "p" + x.id, at: x.received_at, label: `Payment (${x.payment_method ?? "cash"})`, debit: 0, credit: Number(x.amount) })),
      ...((credits as any[]) ?? [])
        .filter((r) => Number(r.credit_applied) > 0)
        .map((r) => ({ key: "r" + r.id, at: r.created_at, label: `Return ${r.return_number}`, debit: 0, credit: Number(r.credit_applied) })),
    ].sort((a, b) => (a.at < b.at ? -1 : a.at > b.at ? 1 : a.debit > 0 ? -1 : 1));
    let running = 0;
    const withBalance = rows.map((r) => {
      running += r.debit - r.credit;
      return { ...r, balance: Math.round(running * 100) / 100 };
    });
    setLedger(withBalance.reverse());
    setLoadingData(false);
  }, [id]);

  useFocusEffect(
    useCallback(() => {
      load();
    }, [load]),
  );

  const activeOrders = orders.filter((o) => o.status !== "cancelled");
  const totalOrders = activeOrders.length;
  const totalSpent = Math.max(0, activeOrders.reduce((sum, o) => sum + Number(o.total), 0) - returnedTotal);
  const totalDue = activeOrders.reduce((sum, o) => sum + orderDue(o), 0);
  const lastOrder = orders[0]?.created_at;

  async function handleRecordPayment() {
    const amount = parseFloat(paymentAmount);
    if (isNaN(amount) || amount <= 0) {
      showAlert("Invalid amount", "Enter a payment amount greater than 0.");
      return;
    }
    if (!business || !session) return;

    if (!isConnected) {
      const alreadyQueued = await getQueuedPaymentTotalForCustomer(business.id, session.user.id, id);
      if (exceedsAmount(amount + alreadyQueued, totalDue)) {
        showAlert(
          "Too much",
          `This customer only owes ${formatCurrency(totalDue)} in total${
            alreadyQueued > 0 ? ` (${formatCurrency(alreadyQueued)} already queued offline)` : ""
          }.`,
        );
        return;
      }
      setRecordingPayment(true);
      await addPendingCustomerPayment(business.id, session.user.id, {
        customerId: id,
        customerName: name,
        amount,
      });
      await refreshOfflineSync();
      setRecordingPayment(false);
      setPaymentAmount("");
      showAlert(
        "Saved Offline",
        "This payment is saved on this device and will sync automatically once you're back online.",
      );
      return;
    }

    if (exceedsAmount(amount, totalDue)) {
      showAlert("Too much", `This customer only owes ${formatCurrency(totalDue)} in total.`);
      return;
    }
    setRecordingPayment(true);
    const { error } = await supabase.rpc("record_customer_payment", {
      p_customer_id: id,
      p_amount: amount,
    });
    setRecordingPayment(false);
    if (error) {
      showAlert("Error", error.message);
      return;
    }
    setPaymentAmount("");
    load();
    const left = Math.max(0, totalDue - amount);
    showAlert("Payment saved", `${formatCurrency(amount)} received. Udhaar left: ${formatCurrency(left)}.`, [
      {
        text: "Send receipt on WhatsApp",
        onPress: () => {
          if (!phone.trim()) return showAlert("No phone number", "Add a phone number for this customer first.");
          openWhatsApp(
            phone.trim(),
            `Assalam o Alaikum ${name}! ${business?.name ?? ""} ko aap ki taraf se ${formatCurrency(amount)} mil gaye. Ab aap ke khate mein ${formatCurrency(left)} baqi hain. Shukriya!`,
          );
        },
      },
      { text: "OK" },
    ]);
  }

  function handleRemindWhatsApp() {
    if (!phone.trim()) {
      showAlert("No phone number", "Add a phone number for this customer first.");
      return;
    }
    const ok = openWhatsApp(
      phone.trim(),
      `Hi ${name}, a friendly reminder that ${formatCurrency(totalDue)} is due on your account with ${business?.name ?? "us"}. Thank you!`,
    );
    if (!ok) showAlert("Invalid phone number", "This phone number doesn't look valid.");
  }

  async function handleShareStatement(format: InvoiceFormat) {
    if (!business) return;
    setSharingStatement(true);
    try {
      await generateCustomerStatement(
        { name: business.name, phone: business.phone, address: business.address, logo_url: business.logo_url },
        name,
        phone || null,
        orders,
        format,
      );
    } catch (e: any) {
      showAlert("Error", e?.message ?? "Could not generate statement.");
    }
    setSharingStatement(false);
  }

  async function handleSave() {
    if (!name.trim()) return showAlert("Missing info", "Customer name is required.");
    setLoading(true);
    const { error } = await supabase
      .from("customers")
      .update({
        name: name.trim(),
        phone: phone.trim() || null,
        email: email.trim() || null,
        address: address.trim() || null,
        notes: notes.trim() || null,
        credit_limit: creditLimit.trim() === "" ? null : Math.max(0, parseFloat(creditLimit) || 0),
      })
      .eq("id", id);
    setLoading(false);
    if (error) {
      showAlert("Error", error.message);
      return;
    }
    router.back();
  }

  function handleDelete() {
    showAlert(
      "Delete this customer?",
      "This cannot be undone. Their past orders stay intact but lose the customer link.",
      [
        { text: "Cancel", style: "cancel" },
        {
          text: "Delete",
          style: "destructive",
          onPress: async () => {
            const { error } = await supabase.from("customers").delete().eq("id", id);
            if (error) showAlert("Error", error.message);
            else router.back();
          },
        },
      ],
    );
  }

  if (loadingData) {
    return (
      <View style={styles.centered}>
        <Text style={{ color: theme.colors.muted }}>Loading...</Text>
      </View>
    );
  }

  return (
    <ScrollView contentContainerStyle={styles.container}>
      <View style={styles.statsRow}>
        <View style={styles.statBox}>
          <Text style={styles.statValue}>{totalOrders}</Text>
          <Text style={styles.statLabel}>Orders</Text>
        </View>
        <View style={styles.statBox}>
          <Text style={styles.statValue}>{formatCurrency(totalSpent)}</Text>
          <Text style={styles.statLabel}>Total Spent</Text>
        </View>
        <View style={styles.statBox}>
          <Text style={[styles.statValue, totalDue > 0 && { color: theme.colors.warning }]}>
            {formatCurrency(totalDue)}
          </Text>
          <Text style={styles.statLabel}>Outstanding</Text>
        </View>
        <View style={styles.statBox}>
          <Text style={styles.statValue}>
            {lastOrder ? new Date(lastOrder).toLocaleDateString() : "—"}
          </Text>
          <Text style={styles.statLabel}>Last Order</Text>
        </View>
      </View>

      <Button
        title="Generate A4 Statement"
        variant="outline"
        loading={sharingStatement}
        onPress={() => handleShareStatement("a4")}
        style={{ marginBottom: theme.spacing.sm }}
      />

      <Button
        title="Generate Thermal Statement"
        variant="outline"
        loading={sharingStatement}
        onPress={() => handleShareStatement("thermal")}
        style={{ marginBottom: theme.spacing.lg }}
      />

      <TextInput style={styles.input} placeholder="Name *" value={name} onChangeText={setName} editable={canEdit} />
      <TextInput
        style={styles.input}
        placeholder="Phone"
        keyboardType="phone-pad"
        value={phone}
        onChangeText={setPhone}
        editable={canEdit}
      />
      <TextInput
        style={styles.input}
        placeholder="Email"
        autoCapitalize="none"
        keyboardType="email-address"
        value={email}
        onChangeText={setEmail}
        editable={canEdit}
      />
      <TextInput style={styles.input} placeholder="Address" value={address} onChangeText={setAddress} editable={canEdit} />
      <TextInput
        style={[styles.input, { height: 80 }]}
        placeholder="Notes"
        multiline
        value={notes}
        onChangeText={setNotes}
        editable={canEdit}
      />
      <TextInput
        style={styles.input}
        placeholder="Udhaar limit (Rs., optional)"
        keyboardType="decimal-pad"
        value={creditLimit}
        onChangeText={setCreditLimit}
        editable={canEdit}
      />

      {canEdit && (
        <Button
          title={loading ? "Saving..." : "Save Changes"}
          onPress={handleSave}
          loading={loading}
          style={{ marginTop: theme.spacing.sm }}
        />
      )}
      {canDelete && (
        <Pressable style={styles.deleteButton} onPress={handleDelete}>
          <Text style={styles.deleteButtonText}>Delete Customer</Text>
        </Pressable>
      )}

      {totalDue > 0 && (
        <View style={styles.paymentSection}>
          <Button
            title="Remind on WhatsApp"
            onPress={handleRemindWhatsApp}
            style={{ backgroundColor: "#25D366", marginBottom: theme.spacing.md }}
          />
          {getSalesRules(permissions, role === "Owner").receive_payments && (
          <>
          <Text style={styles.historyTitle}>Record Payment</Text>
          <Text style={styles.paymentHint}>
            {isConnected
              ? "Applies to their oldest unpaid orders first."
              : "You're offline — this will be saved on this device and applied once it syncs."}
          </Text>
          <View style={styles.paymentRow}>
            <TextInput
              style={[styles.input, { flex: 1, marginRight: theme.spacing.sm, marginBottom: 0 }]}
              placeholder={`Up to ${formatCurrency(totalDue)}`}
              keyboardType="decimal-pad"
              value={paymentAmount}
              onChangeText={setPaymentAmount}
            />
            <Button
              title={recordingPayment ? "Saving..." : isConnected ? "Add" : "Add (Offline)"}
              size="sm"
              loading={recordingPayment}
              onPress={handleRecordPayment}
            />
          </View>
          </>
          )}
        </View>
      )}

      <View style={{ marginTop: theme.spacing.lg }}>
        <SegmentedControl
          options={[
            { label: "Khata", value: "khata" },
            { label: "Orders", value: "orders" },
          ]}
          value={view}
          onChange={setView}
        />
      </View>
      {view === "khata" &&
        (ledger.length === 0 ? (
          <Text style={styles.empty}>No entries yet.</Text>
        ) : (
          <View style={styles.ledger}>
            <View style={styles.ledgerHead}>
              <Text style={[styles.ledgerCell, { flex: 2 }]}>Entry</Text>
              <Text style={[styles.ledgerCell, styles.ledgerNum]}>Sale</Text>
              <Text style={[styles.ledgerCell, styles.ledgerNum]}>Paid</Text>
              <Text style={[styles.ledgerCell, styles.ledgerNum]}>Balance</Text>
            </View>
            {ledger.map((e) => (
              <View key={e.key} style={styles.ledgerRow}>
                <View style={{ flex: 2 }}>
                  <Text style={{ color: theme.colors.text, fontSize: 13 }}>{e.label}</Text>
                  <Text style={{ color: theme.colors.muted, fontSize: 11 }}>{new Date(e.at).toLocaleDateString()}</Text>
                </View>
                <Text style={[styles.ledgerCell, styles.ledgerNum]}>{e.debit ? formatCurrency(e.debit) : ""}</Text>
                <Text style={[styles.ledgerCell, styles.ledgerNum, { color: theme.colors.success }]}>{e.credit ? formatCurrency(e.credit) : ""}</Text>
                <Text style={[styles.ledgerCell, styles.ledgerNum, { fontWeight: "600", color: e.balance > 0 ? theme.colors.warning : theme.colors.text }]}>
                  {formatCurrency(e.balance)}
                </Text>
              </View>
            ))}
          </View>
        ))}
      {view === "orders" && <Text style={styles.historyTitle}>Order History</Text>}
      {view !== "orders" ? null : orders.length === 0 ? (
        <Text style={styles.empty}>No orders yet.</Text>
      ) : (
        orders.map((o) => {
          const due = orderDue(o);
          return (
            <Pressable
              key={o.id}
              style={styles.orderRow}
              onPress={() => router.push(`/(app)/orders/${o.id}`, { withAnchor: true })}
            >
              <Text style={styles.orderText}>{o.order_number}</Text>
              <View style={{ alignItems: "flex-end" }}>
                <Text style={styles.orderAmount}>{formatCurrency(o.total)}</Text>
                {o.status === "cancelled" ? (
                  <Text style={styles.orderCancelled}>Cancelled</Text>
                ) : (
                  due > 0 && <Text style={styles.orderDue}>Due {formatCurrency(due)}</Text>
                )}
              </View>
            </Pressable>
          );
        })
      )}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  ledger: { backgroundColor: theme.colors.surface, borderWidth: 1, borderColor: theme.colors.border, borderRadius: 12, marginTop: theme.spacing.sm, overflow: "hidden" },
  ledgerHead: { flexDirection: "row", gap: 8, paddingHorizontal: 12, paddingVertical: 8, backgroundColor: theme.colors.background },
  ledgerRow: { flexDirection: "row", gap: 8, alignItems: "center", paddingHorizontal: 12, paddingVertical: 8, borderTopWidth: 1, borderTopColor: theme.colors.raised },
  ledgerCell: { flex: 1, fontSize: 12, color: theme.colors.muted },
  ledgerNum: { textAlign: "right", fontVariant: ["tabular-nums"], color: theme.colors.text },
  container: { padding: theme.spacing.lg, backgroundColor: theme.colors.background },
  centered: {
    flex: 1,
    justifyContent: "center",
    alignItems: "center",
    backgroundColor: theme.colors.background,
  },
  statsRow: { flexDirection: "row", justifyContent: "space-between", marginBottom: theme.spacing.lg },
  statBox: {
    flex: 1,
    backgroundColor: theme.colors.surface,
    borderRadius: theme.radius.md,
    borderWidth: 1,
    borderColor: theme.colors.border,
    padding: theme.spacing.sm,
    marginHorizontal: 4,
    alignItems: "center",
  },
  statValue: { fontSize: 14, fontWeight: "700", color: theme.colors.text },
  statLabel: { fontSize: 11, color: theme.colors.muted, marginTop: 2, textAlign: "center" },
  input: {
    borderWidth: 1,
    borderColor: theme.colors.border,
    borderRadius: theme.radius.md,
    padding: theme.spacing.md,
    marginBottom: theme.spacing.md,
    backgroundColor: theme.colors.surface,
  },
  deleteButton: { padding: theme.spacing.md, alignItems: "center", marginTop: theme.spacing.sm },
  deleteButtonText: { color: theme.colors.error, fontWeight: "600" },
  historyTitle: {
    fontSize: 16,
    fontWeight: "700",
    color: theme.colors.text,
    marginTop: theme.spacing.xl,
    marginBottom: theme.spacing.sm,
  },
  empty: { color: theme.colors.muted },
  orderRow: {
    flexDirection: "row",
    justifyContent: "space-between",
    paddingVertical: theme.spacing.sm,
    borderBottomWidth: 1,
    borderBottomColor: theme.colors.border,
  },
  orderText: { color: theme.colors.text },
  orderAmount: { color: theme.colors.text, fontWeight: "600" },
  orderDue: { color: theme.colors.warning, fontSize: 11, marginTop: 2 },
  orderCancelled: { color: theme.colors.muted, fontSize: 11, marginTop: 2 },
  paymentSection: { marginTop: theme.spacing.xl },
  paymentHint: { color: theme.colors.muted, fontSize: 12, marginBottom: theme.spacing.sm },
  paymentRow: { flexDirection: "row", alignItems: "center" },
});
