import { useFocusEffect, useLocalSearchParams, useRouter } from "expo-router";
import { useCallback, useState } from "react";
import { Pressable, ScrollView, View } from "react-native";
import { Text, TextInput } from "../../../../../src/components/translated";
import { supabase } from "../../../../../src/lib/supabase";
import { showAlert } from "../../../../../src/lib/alert";
import { useBusiness } from "../../../../../src/hooks/useBusiness";
import { can } from "../../../../../src/lib/permissions";
import { formatCurrency } from "../../../../../src/lib/currency";
import { openWhatsApp } from "../../../../../src/lib/whatsapp";
import { formStyles } from "../../../../../src/lib/formStyles";
import { theme } from "../../../../../src/lib/theme";
import { Button } from "../../../../../src/components/button";
import { ListRow, StatusPill, listStyles } from "../../../../../src/components/list-table";
import { SegmentedControl } from "../../../../../src/components/segmented-control";

type Entry = {
  id: string;
  kind: "purchase" | "payment" | "return" | "refund";
  label: string;
  amount: number;
  paid?: number;
  cancelled?: boolean;
  at: string;
};

export default function SupplierDetail() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { business, permissions } = useBusiness();
  const router = useRouter();
  const canAdd = can(permissions, "purchases", "add");
  const [name, setName] = useState("");
  const [phone, setPhone] = useState("");
  const [editing, setEditing] = useState(false);
  const [balance, setBalance] = useState(0);
  const [entries, setEntries] = useState<Entry[]>([]);
  const [amount, setAmount] = useState("");
  const [saving, setSaving] = useState(false);
  const [oldBalance, setOldBalance] = useState("");
  const [showOld, setShowOld] = useState(false);
  const [payMethod, setPayMethod] = useState<"cash" | "online" | "bank">("cash");
  const [lastPurchaseId, setLastPurchaseId] = useState<string | null>(null);

  const load = useCallback(async () => {
    if (!business || !id) return;
    const [s, bal, pur, pay, ret, back] = await Promise.all([
      supabase.from("suppliers").select("name, phone").eq("id", id).maybeSingle(),
      supabase.rpc("get_suppliers_with_balance", { p_business_id: business.id }),
      supabase.from("purchases").select("id, purchase_number, kind, total, amount_paid, status, created_at").eq("supplier_id", id),
      supabase.from("supplier_payments").select("id, amount, is_credit, notes, created_at").eq("supplier_id", id),
      supabase.from("purchase_returns").select("id, total, created_at").eq("supplier_id", id),
      supabase.from("supplier_refunds").select("id, amount, created_at").eq("supplier_id", id),
    ]);
    setName(s.data?.name ?? "");
    setPhone(s.data?.phone ?? "");
    const row = ((bal.data as { id: string; balance: number }[] | null) ?? []).find((r) => r.id === id);
    setBalance(Number(row?.balance ?? 0));
    const list: Entry[] = [
      ...((pur.data as any[]) ?? []).map((p) => ({
        id: p.id,
        kind: "purchase" as const,
        label: p.kind === "opening_balance" ? "Old balance" : p.purchase_number,
        amount: Number(p.total),
        paid: Number(p.amount_paid),
        cancelled: p.status === "cancelled",
        at: p.created_at,
      })),
      ...((pay.data as any[]) ?? []).map((p) => ({
        id: p.id,
        kind: "payment" as const,
        label: p.is_credit ? "Kept from a cancelled purchase" : "Payment",
        amount: Number(p.amount),
        at: p.created_at,
      })),
      ...((back.data as any[]) ?? []).map((r) => ({ id: r.id, kind: "refund" as const, label: "Money back from supplier", amount: Number(r.amount), at: r.created_at })),
      ...((ret.data as any[]) ?? []).map((r) => ({ id: r.id, kind: "return" as const, label: "Returned stock", amount: Number(r.total), at: r.created_at })),
    ].sort((a, b) => b.at.localeCompare(a.at));
    setEntries(list);
    setLastPurchaseId(list.find((e) => e.kind === "purchase" && !e.cancelled)?.id ?? null);
  }, [business?.id, id]);

  useFocusEffect(
    useCallback(() => {
      load();
    }, [load]),
  );

  async function pay() {
    const n = parseFloat(amount);
    if (!(n > 0)) return showAlert("Amount", "Enter an amount more than 0.");
    setSaving(true);
    const { error } = await supabase.rpc("record_supplier_payment", { p_supplier_id: id, p_amount: n, p_payment_method: payMethod });
    setSaving(false);
    if (error) return showAlert("Error", error.message);
    setAmount("");
    load();
  }

  // The supplier owes you (after a return or a cancelled purchase) and gives
  // the money back.
  async function received() {
    const n = parseFloat(amount);
    if (!(n > 0)) return showAlert("Amount", "Enter an amount more than 0.");
    setSaving(true);
    const { error } = await supabase.rpc("record_supplier_refund", { p_supplier_id: id, p_amount: n, p_payment_method: payMethod });
    setSaving(false);
    if (error) return showAlert("Error", error.message);
    setAmount("");
    load();
  }

  // What you already owed this supplier before using the app.
  async function addOldBalance() {
    const n = parseFloat(oldBalance);
    if (!(n > 0)) return showAlert("Amount", "Enter an amount more than 0.");
    setSaving(true);
    const { error } = await supabase.rpc("add_supplier_opening_balance", { p_supplier_id: id, p_amount: n });
    setSaving(false);
    if (error) return showAlert("Error", error.message);
    setOldBalance("");
    setShowOld(false);
    load();
  }

  async function saveDetails() {
    if (!name.trim()) return showAlert("Missing info", "Enter the supplier's name.");
    const { error } = await supabase.from("suppliers").update({ name: name.trim(), phone: phone.trim() || null }).eq("id", id);
    if (error) return showAlert("Error", error.message);
    setEditing(false);
  }

  function remove() {
    showAlert("Delete this supplier?", "Their purchases stay in your records without a supplier name.", [
      { text: "Cancel", style: "cancel" },
      {
        text: "Delete",
        style: "destructive",
        onPress: async () => {
          const { error } = await supabase.from("suppliers").delete().eq("id", id);
          if (error) return showAlert("Error", error.message);
          router.back();
        },
      },
    ]);
  }

  return (
    <ScrollView contentContainerStyle={formStyles.container}>
      {editing ? (
        <View style={formStyles.card}>
          <TextInput style={formStyles.input} placeholder="Supplier name *" value={name} onChangeText={setName} />
          <TextInput style={formStyles.input} placeholder="Phone (optional)" keyboardType="phone-pad" value={phone} onChangeText={setPhone} />
          <View style={{ flexDirection: "row", gap: 8 }}>
            <Button title="Save" size="sm" onPress={saveDetails} />
            <Button title="Cancel" size="sm" variant="outline" onPress={() => { setEditing(false); load(); }} />
          </View>
        </View>
      ) : (
        <View style={formStyles.rowBetween}>
          <View style={{ flex: 1 }}>
            <Text style={{ fontSize: 22, fontWeight: "600", color: theme.colors.text }}>{name}</Text>
            {phone ? <Text style={formStyles.muted}>{phone}</Text> : null}
          </View>
          {canAdd && (
            <Pressable onPress={() => setEditing(true)} hitSlop={8}>
              <Text style={{ color: theme.colors.primary, fontWeight: "500" }}>Edit</Text>
            </Pressable>
          )}
        </View>
      )}

      <View style={[formStyles.card, { marginTop: theme.spacing.md }]}>
        <Text style={formStyles.label}>{balance < 0 ? "Supplier owes you" : "You owe"}</Text>
        <Text style={[formStyles.big, balance > 0 && { color: theme.colors.warning }, balance < 0 && { color: theme.colors.success }]}>
          {formatCurrency(Math.abs(balance))}
        </Text>
      </View>

      {canAdd && balance > 0 && (
        <>
          <Text style={formStyles.label}>Pay the supplier</Text>
          <TextInput style={formStyles.input} keyboardType="decimal-pad" placeholder="Amount (Rs.) *" value={amount} onChangeText={setAmount} />
          <SegmentedControl
            options={[
              { label: "Cash", value: "cash" },
              { label: "JazzCash / Easypaisa", value: "online" },
              { label: "Bank", value: "bank" },
            ]}
            value={payMethod}
            onChange={setPayMethod}
          />
          <Button title={saving ? "Saving..." : "Record Payment"} onPress={pay} loading={saving} />
        </>
      )}
      {canAdd && balance < 0 && (
        <>
          <Text style={formStyles.label}>Money the supplier gave back</Text>
          <TextInput style={formStyles.input} keyboardType="decimal-pad" placeholder="Amount (Rs.) *" value={amount} onChangeText={setAmount} />
          <SegmentedControl
            options={[
              { label: "Cash", value: "cash" },
              { label: "JazzCash / Easypaisa", value: "online" },
              { label: "Bank", value: "bank" },
            ]}
            value={payMethod}
            onChange={setPayMethod}
          />
          <Button title={saving ? "Saving..." : "Record money received"} onPress={received} loading={saving} />
        </>
      )}
      {canAdd && editing &&
        (showOld ? (
          <View style={[formStyles.card, { marginTop: theme.spacing.sm }]}>
            <Text style={formStyles.label}>Old balance you owed before the app</Text>
            <TextInput style={formStyles.input} keyboardType="decimal-pad" placeholder="Amount (Rs.) *" value={oldBalance} onChangeText={setOldBalance} />
            <View style={{ flexDirection: "row", gap: 8 }}>
              <Button title="Save" size="sm" onPress={addOldBalance} loading={saving} />
              <Button title="Cancel" size="sm" variant="outline" onPress={() => setShowOld(false)} />
            </View>
          </View>
        ) : (
          <Pressable onPress={() => setShowOld(true)} style={{ marginTop: theme.spacing.sm }} hitSlop={6}>
            <Text style={{ color: theme.colors.primary, fontWeight: "500" }}>+ Add old balance</Text>
          </Pressable>
        ))}
      {canAdd && (
        <View style={{ flexDirection: "row", gap: 8, marginTop: theme.spacing.sm }}>
          <Button
            title={lastPurchaseId ? "Repeat last purchase" : "+ Purchase"}
            variant="outline"
            style={{ flex: 1 }}
            onPress={() =>
              router.push(
                lastPurchaseId
                  ? { pathname: "/(app)/more/purchases/new", params: { repeat: lastPurchaseId } }
                  : "/(app)/more/purchases/new",
              )
            }
          />
          <Button
            title="Return stock"
            variant="outline"
            style={{ flex: 1 }}
            onPress={() => router.push(`/(app)/more/purchases/supplier-return?supplier=${id}`)}
          />
        </View>
      )}
      {phone ? (
        <Button
          title="Message on WhatsApp"
          variant="outline"
          style={{ marginTop: theme.spacing.sm }}
          onPress={() => openWhatsApp(phone, `Assalam o Alaikum ${name}, ${business?.name ?? ""} se.`)}
        />
      ) : null}

      <Text style={formStyles.sectionTitle}>History</Text>
      <View style={listStyles.card}>
        {entries.length === 0 ? (
          <View style={listStyles.emptyBox}>
            <Text style={listStyles.emptyText}>No purchases or payments yet.</Text>
          </View>
        ) : (
          entries.map((e) => (
            <ListRow
              key={e.kind + e.id}
              onPress={e.kind === "purchase" ? () => router.push({ pathname: "/(app)/more/purchases/[id]", params: { id: e.id } }) : undefined}
            >
              <View style={{ flex: 1 }}>
                <Text style={listStyles.primary}>{e.label}</Text>
                <Text style={listStyles.secondary}>{new Date(e.at).toLocaleDateString()}</Text>
              </View>
              <View style={{ alignItems: "flex-end", gap: 4 }}>
                <Text
                  style={[
                    listStyles.amount,
                    (e.kind === "payment" || e.kind === "return") && { color: theme.colors.success },
                    e.cancelled && { textDecorationLine: "line-through", color: theme.colors.muted },
                  ]}
                >
                  {e.kind === "payment" || e.kind === "return" ? "- " : e.kind === "refund" ? "+ " : ""}
                  {formatCurrency(e.amount)}
                </Text>
                {e.cancelled ? (
                  <StatusPill tone="muted" label="Cancelled" />
                ) : (
                  e.kind === "purchase" && e.paid !== undefined && e.paid < e.amount && (
                    <Text style={listStyles.secondary}>{`Paid ${formatCurrency(e.paid)}`}</Text>
                  )
                )}
              </View>
            </ListRow>
          ))
        )}
      </View>

      {canAdd && (
        <Pressable onPress={remove} style={{ marginTop: theme.spacing.lg, alignItems: "center" }}>
          <Text style={{ color: theme.colors.error }}>Delete supplier</Text>
        </Pressable>
      )}
    </ScrollView>
  );
}
