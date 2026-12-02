import { useFocusEffect, useLocalSearchParams } from "expo-router";
import { useCallback, useState } from "react";
import { ScrollView, View } from "react-native";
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
import { ListRow, listStyles } from "../../../../../src/components/list-table";

type Entry = { id: string; kind: "purchase" | "payment"; label: string; amount: number; paid?: number; at: string };

export default function SupplierDetail() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { business, permissions } = useBusiness();
  const canAdd = can(permissions, "purchases", "add");
  const [name, setName] = useState("");
  const [phone, setPhone] = useState<string | null>(null);
  const [balance, setBalance] = useState(0);
  const [entries, setEntries] = useState<Entry[]>([]);
  const [amount, setAmount] = useState("");
  const [saving, setSaving] = useState(false);

  const load = useCallback(async () => {
    if (!business || !id) return;
    const [s, bal, pur, pay] = await Promise.all([
      supabase.from("suppliers").select("name, phone").eq("id", id).maybeSingle(),
      supabase.rpc("get_suppliers_with_balance", { p_business_id: business.id }),
      supabase.from("purchases").select("id, purchase_number, total, amount_paid, created_at").eq("supplier_id", id),
      supabase.from("supplier_payments").select("id, amount, payment_method, created_at").eq("supplier_id", id),
    ]);
    setName(s.data?.name ?? "");
    setPhone(s.data?.phone ?? null);
    const row = ((bal.data as { id: string; balance: number }[] | null) ?? []).find((r) => r.id === id);
    setBalance(Number(row?.balance ?? 0));
    const list: Entry[] = [
      ...((pur.data as any[]) ?? []).map((p) => ({
        id: p.id,
        kind: "purchase" as const,
        label: p.purchase_number,
        amount: Number(p.total),
        paid: Number(p.amount_paid),
        at: p.created_at,
      })),
      ...((pay.data as any[]) ?? []).map((p) => ({
        id: p.id,
        kind: "payment" as const,
        label: "Payment",
        amount: Number(p.amount),
        at: p.created_at,
      })),
    ].sort((a, b) => b.at.localeCompare(a.at));
    setEntries(list);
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
    const { error } = await supabase.rpc("record_supplier_payment", { p_supplier_id: id, p_amount: n, p_payment_method: "cash" });
    setSaving(false);
    if (error) return showAlert("Error", error.message);
    setAmount("");
    load();
  }

  return (
    <ScrollView contentContainerStyle={formStyles.container}>
      <Text style={{ fontSize: 22, fontWeight: "600", color: theme.colors.text }}>{name}</Text>
      {phone ? <Text style={formStyles.muted}>{phone}</Text> : null}

      <View style={[formStyles.card, { marginTop: theme.spacing.md }]}>
        <Text style={formStyles.label}>You owe</Text>
        <Text style={[formStyles.big, balance > 0 && { color: theme.colors.warning }]}>{formatCurrency(balance)}</Text>
      </View>

      {canAdd && balance > 0 && (
        <>
          <Text style={formStyles.label}>Pay the supplier</Text>
          <TextInput style={formStyles.input} keyboardType="decimal-pad" placeholder="Amount (Rs.) *" value={amount} onChangeText={setAmount} />
          <Button title={saving ? "Saving..." : "Record Payment"} onPress={pay} loading={saving} />
        </>
      )}
      {phone && (
        <Button
          title="Message on WhatsApp"
          variant="outline"
          style={{ marginTop: theme.spacing.sm }}
          onPress={() => openWhatsApp(phone, `Assalam o Alaikum ${name}, ${business?.name ?? ""} se.`)}
        />
      )}

      <Text style={formStyles.sectionTitle}>History</Text>
      <View style={listStyles.card}>
        {entries.length === 0 ? (
          <View style={listStyles.emptyBox}>
            <Text style={listStyles.emptyText}>No purchases or payments yet.</Text>
          </View>
        ) : (
          entries.map((e) => (
            <ListRow key={e.kind + e.id}>
              <View style={{ flex: 1 }}>
                <Text style={listStyles.primary}>{e.label}</Text>
                <Text style={listStyles.secondary}>{new Date(e.at).toLocaleDateString()}</Text>
              </View>
              <View style={{ alignItems: "flex-end" }}>
                <Text style={[listStyles.amount, e.kind === "payment" && { color: theme.colors.success }]}>
                  {e.kind === "payment" ? "- " : ""}
                  {formatCurrency(e.amount)}
                </Text>
                {e.kind === "purchase" && e.paid !== undefined && e.paid < e.amount && (
                  <Text style={listStyles.secondary}>Paid {formatCurrency(e.paid)}</Text>
                )}
              </View>
            </ListRow>
          ))
        )}
      </View>
    </ScrollView>
  );
}
