import { useCallback, useState } from "react";
import { View, Pressable, StyleSheet, ScrollView } from "react-native";
import { Ionicons } from "@expo/vector-icons";
import { Text, TextInput } from "../../../src/components/translated";
import { useLocalSearchParams, useRouter, useFocusEffect } from "expo-router";
import { supabase } from "../../../src/lib/supabase";
import { showAlert } from "../../../src/lib/alert";
import { useAuth } from "../../../src/hooks/useAuth";
import { useBusiness } from "../../../src/hooks/useBusiness";
import { useSubscription } from "../../../src/hooks/useSubscription";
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
  kind?: string;
  notes?: string | null;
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
  const { hasModule } = useSubscription();
  // A khata-only shop has no sales; its udhaar is typed in here.
  const sells = hasModule("sales") || hasModule("invoice");
  const [name, setName] = useState("");
  const [phone, setPhone] = useState("");
  const [email, setEmail] = useState("");
  const [address, setAddress] = useState("");
  const [notes, setNotes] = useState("");
  const [creditLimit, setCreditLimit] = useState("");
  const [orders, setOrders] = useState<Order[]>([]);
  // Khata: every sale, payment and return credit in date order with the
  // running balance, like a paper ledger.
  const [ledger, setLedger] = useState<{ key: string; at: string; label: string; debit: number; credit: number; balance: number; orderId?: string }[]>([]);
  const [view, setView] = useState<"khata" | "orders">("khata");
  const [returnedTotal, setReturnedTotal] = useState(0);
  const [loading, setLoading] = useState(false);
  const [loadingData, setLoadingData] = useState(true);
  const [paymentAmount, setPaymentAmount] = useState("");
  // Which of the two khata actions is open; only one form shows at a time.
  const [action, setAction] = useState<"receive" | "udhaar" | null>(null);
  const [recordingPayment, setRecordingPayment] = useState(false);
  const [sharingStatement, setSharingStatement] = useState(false);
  // Money paid ahead that has not yet paid for any udhaar.
  const [unapplied, setUnapplied] = useState(0);
  // The server's own totals, the same ones the customer list shows. Staff who
  // may see the khata but not every sale or payment would otherwise get a
  // wrong total worked out from the rows they can read.
  const [serverBalance, setServerBalance] = useState<{ due: number; advance: number } | null>(null);
  const [udhaarAmount, setUdhaarAmount] = useState("");
  const [udhaarNote, setUdhaarNote] = useState("");
  const [savingUdhaar, setSavingUdhaar] = useState(false);
  const [payMethod, setPayMethod] = useState<"cash" | "online" | "bank">("cash");
  const [editing, setEditing] = useState(false);

  const businessId = business?.id;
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
      .select("id, order_number, status, kind, notes, total, amount_paid, credited_amount, created_at")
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

    if (businessId) {
      const { data: balances } = await supabase.rpc("get_customers_with_balance", { p_business_id: businessId });
      const mine = ((balances as { id: string; total_due: number; advance: number }[] | null) ?? []).find((b) => b.id === id);
      setServerBalance(mine ? { due: Number(mine.total_due), advance: Number(mine.advance ?? 0) } : null);
    }
    const live = (orderData ?? []).filter((o: any) => o.status === "completed");
    const liveIds = new Set(live.map((o: any) => o.id));
    const [{ data: pays }, { data: credits }, { data: advances }] = await Promise.all([
      supabase.from("order_payments").select("id, order_id, amount, payment_method, received_at").eq("customer_id", id),
      supabase.from("returns").select("id, return_number, credit_applied, created_at").eq("customer_id", id),
      supabase.from("customer_payments").select("id, amount, applied, payment_method, created_at").eq("customer_id", id),
    ]);
    setUnapplied(((advances as any[]) ?? []).reduce((s, a) => s + Number(a.amount) - Number(a.applied ?? 0), 0));
    const rows = [
      ...live.map((o: any) => ({
        key: "o" + o.id,
        orderId: o.id as string,
        at: o.created_at,
        label: o.kind === "opening_balance" ? (o.notes ?? "Udhaar") : `Sale ${o.order_number}`,
        debit: Number(o.total),
        credit: 0,
      })),
      ...((advances as any[]) ?? []).map((a) => ({
        key: "a" + a.id,
        at: a.created_at,
        label: `Advance (${a.payment_method ?? "cash"})`,
        debit: 0,
        credit: Number(a.amount),
      })),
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
  }, [id, businessId]);

  useFocusEffect(
    useCallback(() => {
      load();
    }, [load]),
  );

  const activeOrders = orders.filter((o) => o.status !== "cancelled");
  const sales = activeOrders.filter((o) => o.kind !== "opening_balance");
  const totalOrders = sales.length;
  const totalSpent = Math.max(0, sales.reduce((sum, o) => sum + Number(o.total), 0) - returnedTotal);
  const ordersDue = activeOrders.reduce((sum, o) => sum + orderDue(o), 0);
  const totalDue = serverBalance ? serverBalance.due : Math.max(0, ordersDue - unapplied);
  const advance = serverBalance ? serverBalance.advance : Math.max(0, unapplied - ordersDue);
  const canReceive = getSalesRules(permissions, role === "Owner").receive_payments;
  const lastOrder = orders[0]?.created_at;

  async function handleRecordPayment() {
    const amount = parseFloat(paymentAmount);
    if (isNaN(amount) || amount <= 0) {
      showAlert("Invalid amount", "Enter a payment amount greater than 0.");
      return;
    }
    if (!business || !session) return;

    // More than the udhaar is kept as advance for their next purchase.
    const alreadyQueued = isConnected ? 0 : await getQueuedPaymentTotalForCustomer(business.id, session.user.id, id);
    if (exceedsAmount(amount + alreadyQueued, totalDue)) {
      const extra = amount + alreadyQueued - totalDue;
      const ok = await new Promise<boolean>((resolve) =>
        showAlert(
          "Keep as advance?",
          totalDue > 0
            ? `Udhaar is ${formatCurrency(totalDue)}. The extra ${formatCurrency(extra)} will be kept as advance and used for their next udhaar.`
            : `This customer has no udhaar. ${formatCurrency(extra)} will be kept as advance and used for their next udhaar.`,
          [
            { text: "Cancel", style: "cancel", onPress: () => resolve(false) },
            { text: "Keep as advance", onPress: () => resolve(true) },
          ],
        ),
      );
      if (!ok) return;
    }

    if (!isConnected) {
      setRecordingPayment(true);
      await addPendingCustomerPayment(business.id, session.user.id, {
        customerId: id,
        customerName: name,
        amount,
        method: payMethod,
      });
      await refreshOfflineSync();
      setRecordingPayment(false);
      setPaymentAmount("");
      setAction(null);
      showAlert(
        "Saved Offline",
        "This payment is saved on this device and will sync automatically once you're back online.",
      );
      return;
    }

    setRecordingPayment(true);
    const { error } = await supabase.rpc("record_customer_payment", {
      p_customer_id: id,
      p_amount: amount,
      p_payment_method: payMethod,
    });
    setRecordingPayment(false);
    if (error) {
      showAlert("Error", error.message);
      return;
    }
    setPaymentAmount("");
    setAction(null);
    load();
    const left = Math.max(0, totalDue - amount);
    const extra = Math.max(0, amount - totalDue) + advance;
    showAlert(
      "Payment saved",
      extra > 0
        ? `${formatCurrency(amount)} received. Advance with you: ${formatCurrency(extra)}.`
        : `${formatCurrency(amount)} received. Udhaar left: ${formatCurrency(left)}.`,
      [
      {
        text: "Send receipt on WhatsApp",
        onPress: () => {
          if (!phone.trim()) return showAlert("No phone number", "Add a phone number for this customer first.");
          openWhatsApp(
            phone.trim(),
            extra > 0
              ? `Assalam o Alaikum ${name}! ${business?.name ?? ""} ko aap ki taraf se ${formatCurrency(amount)} mil gaye. Aap ka ${formatCurrency(extra)} advance jama hai. Shukriya!`
              : `Assalam o Alaikum ${name}! ${business?.name ?? ""} ko aap ki taraf se ${formatCurrency(amount)} mil gaye. Ab aap ke khate mein ${formatCurrency(left)} baqi hain. Shukriya!`,
          );
        },
      },
      { text: "OK" },
      ],
    );
  }

  // Udhaar given without a sale: goods taken, cash lent, or what they owed
  // before the shop started using the app. The note shows in their khata.
  async function handleGiveUdhaar() {
    const amount = parseFloat(udhaarAmount);
    if (!(amount > 0)) return showAlert("Invalid amount", "Enter an amount more than 0.");
    const note = udhaarNote.trim();
    if (!isConnected) {
      if (!business || !session) return;
      setSavingUdhaar(true);
      await addPendingCustomerPayment(business.id, session.user.id, {
        customerId: id,
        customerName: name,
        amount,
        kind: "udhaar",
        note: note || "Udhaar",
      });
      await refreshOfflineSync();
      setSavingUdhaar(false);
      setUdhaarAmount("");
      setUdhaarNote("");
      setAction(null);
      return showAlert(
        "Saved Offline",
        "This udhaar is saved on this device and will be added to their khata once you're back online.",
      );
    }
    setSavingUdhaar(true);
    const { error } = await supabase.rpc("add_customer_opening_balance", {
      p_customer_id: id,
      p_amount: amount,
      p_note: note || "Udhaar",
    });
    setSavingUdhaar(false);
    if (error) return showAlert("Error", error.message);
    setUdhaarAmount("");
    setUdhaarNote("");
    setAction(null);
    load();
    const nowDue = Math.max(0, totalDue + amount - advance);
    showAlert("Udhaar added", `${formatCurrency(amount)} added. Udhaar now: ${formatCurrency(nowDue)}.`, [
      {
        text: "Send on WhatsApp",
        onPress: () => {
          if (!phone.trim()) return showAlert("No phone number", "Add a phone number for this customer first.");
          openWhatsApp(
            phone.trim(),
            `Assalam o Alaikum ${name}! ${business?.name ?? ""} ke khate mein ${formatCurrency(amount)} udhaar likha gaya${note ? ` (${note})` : ""}. Ab kul udhaar ${formatCurrency(nowDue)} hai. Shukriya!`,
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
    setEditing(false);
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
      {/* The one number that matters, and what to do about it. */}
      <View style={styles.balanceCard}>
        <Text style={styles.balanceName}>{name}</Text>
        {phone ? <Text style={styles.balanceSub}>{phone}</Text> : null}
        <Text style={[styles.balanceLabel, { marginTop: theme.spacing.md }]}>
          {totalDue > 0 ? "Udhaar (they owe you)" : advance > 0 ? "Advance (you owe them)" : "Khata"}
        </Text>
        <Text
          style={[
            styles.balanceAmount,
            totalDue > 0 && { color: theme.colors.warning },
            advance > 0 && { color: theme.colors.success },
          ]}
        >
          {totalDue > 0 ? formatCurrency(totalDue) : advance > 0 ? formatCurrency(advance) : "Settled"}
        </Text>
        {sells && (
          <Text style={styles.balanceSub}>
            {`${totalOrders} sales · ${formatCurrency(totalSpent)}${lastOrder ? ` · last ${new Date(lastOrder).toLocaleDateString()}` : ""}`}
          </Text>
        )}
      </View>

      {(canReceive || canEdit) && (
        <View style={styles.bigActions}>
          {canReceive && (
            <Pressable
              style={[styles.bigAction, action === "receive" && styles.bigActionReceiveOn]}
              onPress={() => setAction((a) => (a === "receive" ? null : "receive"))}
              accessibilityRole="button"
            >
              <Ionicons name="arrow-down-circle-outline" size={24} color={theme.colors.success} />
              <Text style={styles.bigActionText}>Money received</Text>
            </Pressable>
          )}
          {canEdit && (
            <Pressable
              style={[styles.bigAction, action === "udhaar" && styles.bigActionUdhaarOn]}
              onPress={() => setAction((a) => (a === "udhaar" ? null : "udhaar"))}
              accessibilityRole="button"
            >
              <Ionicons name="arrow-up-circle-outline" size={24} color={theme.colors.warning} />
              <Text style={styles.bigActionText}>Udhaar given</Text>
            </Pressable>
          )}
        </View>
      )}

      {canReceive && action === "receive" && (
        <View style={styles.actionForm}>
          {totalDue > 0 && (
            <Pressable style={styles.fullChip} onPress={() => setPaymentAmount(String(totalDue))}>
              <Text style={styles.fullChipText}>{`Full udhaar: ${formatCurrency(totalDue)}`}</Text>
            </Pressable>
          )}
          <View style={styles.paymentRow}>
            <TextInput
              style={[styles.input, { flex: 1, minWidth: 0, marginRight: theme.spacing.sm, marginBottom: 0, fontSize: 18 }]}
              placeholder="Amount (Rs.)"
              keyboardType="decimal-pad"
              value={paymentAmount}
              onChangeText={setPaymentAmount}
            />
            <Button
              title={recordingPayment ? "Saving..." : isConnected ? "Save" : "Save (offline)"}
              loading={recordingPayment}
              onPress={handleRecordPayment}
            />
          </View>
          <SegmentedControl
            options={[
              { label: "Cash", value: "cash" },
              { label: "JazzCash / Easypaisa", value: "online" },
              { label: "Bank", value: "bank" },
            ]}
            value={payMethod}
            onChange={setPayMethod}
          />
          <Text style={styles.paymentHint}>
            {isConnected
              ? "Oldest udhaar is paid first. Anything extra stays in their khata as advance."
              : "You're offline — this will be saved on this device and applied once it syncs."}
          </Text>
        </View>
      )}

      {canEdit && action === "udhaar" && (
        <View style={styles.actionForm}>
          <View style={styles.paymentRow}>
            <TextInput
              style={[styles.input, { flex: 1, minWidth: 0, marginRight: theme.spacing.sm, marginBottom: 0, fontSize: 18 }]}
              placeholder="Amount (Rs.)"
              keyboardType="decimal-pad"
              value={udhaarAmount}
              onChangeText={setUdhaarAmount}
            />
            <Button
              title={savingUdhaar ? "Saving..." : isConnected ? "Add" : "Add (offline)"}
              loading={savingUdhaar}
              onPress={handleGiveUdhaar}
            />
          </View>
          <TextInput
            style={[styles.input, { marginTop: theme.spacing.sm, marginBottom: 0 }]}
            placeholder="For what? (e.g. 2 bags of flour, old udhaar)"
            value={udhaarNote}
            onChangeText={setUdhaarNote}
            maxLength={120}
          />
          <Text style={styles.paymentHint}>
            {sells
              ? "Sales on udhaar are added by themselves. Use this for anything else, like old udhaar or cash lent."
              : "Write what they took and how much. It goes into their khata."}
          </Text>
        </View>
      )}

      <View style={styles.actionsRow}>
        {totalDue > 0 && (
          <Button title="Remind on WhatsApp" size="sm" onPress={handleRemindWhatsApp} style={{ backgroundColor: "#25D366" }} />
        )}
        <Button
          title="Send statement"
          size="sm"
          variant="outline"
          loading={sharingStatement}
          onPress={() =>
            showAlert("Send statement", "Which size?", [
              { text: "Small (thermal)", onPress: () => handleShareStatement("thermal") },
              { text: "Full page (A4)", onPress: () => handleShareStatement("a4") },
              { text: "Cancel", style: "cancel" },
            ])
          }
        />
        {(canEdit || canDelete) && (
          <Button title={editing ? "Close" : "Edit details"} size="sm" variant="ghost" onPress={() => setEditing((v) => !v)} />
        )}
      </View>

      {editing && (
        <View style={styles.editCard}>
          <TextInput style={styles.input} placeholder="Name *" value={name} onChangeText={setName} editable={canEdit} />
          <TextInput
            style={styles.input}
            placeholder="Phone"
            keyboardType="phone-pad"
            value={phone}
            onChangeText={setPhone}
            editable={canEdit}
          />
          <TextInput style={styles.input} placeholder="Address" value={address} onChangeText={setAddress} editable={canEdit} />
          <TextInput
            style={[styles.input, { height: 70 }]}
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
          {canEdit && <Button title={loading ? "Saving..." : "Save Changes"} onPress={handleSave} loading={loading} />}
          {canDelete && (
            <Pressable style={styles.deleteButton} onPress={handleDelete}>
              <Text style={styles.deleteButtonText}>Delete Customer</Text>
            </Pressable>
          )}
        </View>
      )}

      {sells ? (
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
      ) : (
        <Text style={[styles.historyTitle, { marginTop: theme.spacing.lg }]}>Khata</Text>
      )}
      {view === "khata" &&
        (ledger.length === 0 ? (
          <Text style={styles.empty}>No entries yet.</Text>
        ) : (
          <View style={styles.ledger}>
            <View style={styles.ledgerHead}>
              <Text style={[styles.ledgerCell, { flex: 2 }]}>Entry</Text>
              <Text style={[styles.ledgerCell, styles.ledgerNum]}>{sells ? "Sale" : "Udhaar"}</Text>
              <Text style={[styles.ledgerCell, styles.ledgerNum]}>Paid</Text>
              <Text style={[styles.ledgerCell, styles.ledgerNum]}>Balance</Text>
            </View>
            {ledger.map((e) => (
              <Pressable
                key={e.key}
                style={styles.ledgerRow}
                disabled={!e.orderId}
                onPress={() => e.orderId && router.push(`/(app)/orders/${e.orderId}`, { withAnchor: true })}
              >
                <View style={{ flex: 2 }}>
                  <Text style={{ color: theme.colors.text, fontSize: 13 }}>{e.label}</Text>
                  <Text style={{ color: theme.colors.muted, fontSize: 11 }}>{new Date(e.at).toLocaleDateString()}</Text>
                </View>
                <Text style={[styles.ledgerCell, styles.ledgerNum]}>{e.debit ? formatCurrency(e.debit) : ""}</Text>
                <Text style={[styles.ledgerCell, styles.ledgerNum, { color: theme.colors.success }]}>{e.credit ? formatCurrency(e.credit) : ""}</Text>
                <Text style={[styles.ledgerCell, styles.ledgerNum, { fontWeight: "600", color: e.balance > 0 ? theme.colors.warning : theme.colors.text }]}>
                  {formatCurrency(e.balance)}
                </Text>
              </Pressable>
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
              <Text style={styles.orderText}>{o.kind === "opening_balance" ? (o.notes ?? "Udhaar") : o.order_number}</Text>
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
  balanceCard: { backgroundColor: theme.colors.surface, borderWidth: 1, borderColor: theme.colors.border, borderRadius: 14, padding: theme.spacing.lg, alignItems: "center" },
  balanceName: { fontSize: 20, fontWeight: "700", color: theme.colors.text },
  balanceLabel: { color: theme.colors.muted, fontSize: 13 },
  balanceAmount: { fontSize: 30, fontWeight: "800", color: theme.colors.text, marginVertical: 2 },
  balanceSub: { color: theme.colors.muted, fontSize: 13, textAlign: "center" },
  actionsRow: { flexDirection: "row", flexWrap: "wrap", gap: 8, marginTop: theme.spacing.md },
  editCard: { marginTop: theme.spacing.md, padding: theme.spacing.md, borderWidth: 1, borderColor: theme.colors.border, borderRadius: 12, backgroundColor: theme.colors.surface },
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
  bigActions: { flexDirection: "row", gap: 12, marginTop: theme.spacing.lg },
  bigAction: {
    flex: 1,
    alignItems: "center",
    justifyContent: "center",
    gap: 6,
    minHeight: 84,
    paddingVertical: 12,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: theme.colors.border,
    backgroundColor: theme.colors.surface,
  },
  bigActionReceiveOn: { borderColor: theme.colors.success, borderWidth: 2 },
  bigActionUdhaarOn: { borderColor: theme.colors.warning, borderWidth: 2 },
  bigActionText: { fontSize: 15, fontWeight: "600", color: theme.colors.text, textAlign: "center" },
  actionForm: {
    marginTop: theme.spacing.md,
    padding: theme.spacing.md,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: theme.colors.border,
    backgroundColor: theme.colors.surface,
  },
  fullChip: {
    alignSelf: "flex-start",
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: 8,
    backgroundColor: theme.colors.background,
    borderWidth: 1,
    borderColor: theme.colors.border,
    marginBottom: theme.spacing.sm,
  },
  fullChipText: { color: theme.colors.primary, fontWeight: "600", fontSize: 14 },
  paymentHint: { color: theme.colors.muted, fontSize: 12, marginBottom: theme.spacing.sm },
  paymentRow: { flexDirection: "row", alignItems: "center" },
});
