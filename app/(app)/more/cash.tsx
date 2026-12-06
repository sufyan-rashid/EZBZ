import { useFocusEffect } from "expo-router";
import { useCallback, useState } from "react";
import { Pressable, ScrollView, View } from "react-native";
import { Text, TextInput } from "../../../src/components/translated";
import { supabase } from "../../../src/lib/supabase";
import { showAlert } from "../../../src/lib/alert";
import { useBusiness } from "../../../src/hooks/useBusiness";
import { can } from "../../../src/lib/permissions";
import { formatCurrency } from "../../../src/lib/currency";
import { formStyles } from "../../../src/lib/formStyles";
import { theme } from "../../../src/lib/theme";
import { Button } from "../../../src/components/button";
import { SegmentedControl } from "../../../src/components/segmented-control";

type CashBook = {
  date: string;
  opening: number;
  opening_from: "entered" | "last_count" | "none";
  cash_in: Record<string, number>;
  cash_out: Record<string, number>;
  in_total: number;
  out_total: number;
  expected: number;
  counted: number | null;
  difference: number | null;
  entries: { id: string; kind: string; amount: number; note: string | null; created_at: string }[];
};

const IN_LABELS: Record<string, string> = {
  sales: "Sales and udhaar received",
  advances: "Advance received",
  supplier_refunds: "Money back from suppliers",
  purchase_cancel_refunds: "Cancelled purchases, money back",
  deposits: "Money put in",
};
const OUT_LABELS: Record<string, string> = {
  refunds: "Refunds to customers",
  expenses: "Expenses",
  supplier_payments: "Paid to suppliers",
  purchases_paid: "Paid for stock",
  withdrawals: "Owner took out",
};
const ENTRY_LABELS: Record<string, string> = {
  opening: "Opening cash",
  count: "Cash counted",
  withdrawal: "Owner took out",
  deposit: "Money put in",
};

function isoDay(d: Date) {
  const m = String(d.getMonth() + 1).padStart(2, "0");
  const day = String(d.getDate()).padStart(2, "0");
  return `${d.getFullYear()}-${m}-${day}`;
}

// The galla: what cash should be in the drawer today, from every cash sale,
// payment, refund and expense, and what was really counted.
export default function CashDrawer() {
  const { business, permissions, role } = useBusiness();
  const isOwner = role === "Owner";
  const [day, setDay] = useState(() => new Date());
  const [book, setBook] = useState<CashBook | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [counted, setCounted] = useState("");
  const [opening, setOpening] = useState("");
  const [showOpening, setShowOpening] = useState(false);
  const [moveKind, setMoveKind] = useState<"withdrawal" | "deposit">("withdrawal");
  const [moveAmount, setMoveAmount] = useState("");
  const [moveNote, setMoveNote] = useState("");
  const [busy, setBusy] = useState(false);
  const date = isoDay(day);
  const isToday = date === isoDay(new Date());

  const businessId = business?.id;
  const load = useCallback(async () => {
    if (!businessId) return;
    const { data, error: err } = await supabase.rpc("get_cash_book", { p_business_id: businessId, p_date: date });
    if (err) {
      setError(err.message);
      setBook(null);
      return;
    }
    setError(null);
    setBook(data as CashBook);
  }, [businessId, date]);

  useFocusEffect(
    useCallback(() => {
      load();
    }, [load]),
  );

  function shiftDay(n: number) {
    const d = new Date(day);
    d.setDate(d.getDate() + n);
    if (d > new Date()) return;
    setDay(d);
  }

  async function addEntry(kind: string, amountText: string, note: string | null, after: () => void) {
    if (!business) return;
    const n = parseFloat(amountText);
    if (isNaN(n) || n < 0 || ((kind === "withdrawal" || kind === "deposit") && n === 0)) {
      return showAlert("Invalid amount", "Enter a valid amount.");
    }
    setBusy(true);
    const { error: err } = await supabase.rpc("add_cash_entry", {
      p_business_id: business.id,
      p_kind: kind,
      p_amount: n,
      p_note: note,
      p_date: date,
    });
    setBusy(false);
    if (err) return showAlert("Error", err.message);
    after();
    load();
  }

  function removeEntry(id: string) {
    showAlert("Delete this entry?", undefined, [
      { text: "Cancel", style: "cancel" },
      {
        text: "Delete",
        style: "destructive",
        onPress: async () => {
          const { error: err } = await supabase.rpc("delete_cash_entry", { p_id: id });
          if (err) return showAlert("Error", err.message);
          load();
        },
      },
    ]);
  }

  if (!can(permissions, "reports", "view")) {
    return (
      <View style={formStyles.centered}>
        <Text style={formStyles.muted}>You don&apos;t have permission to view the cash drawer.</Text>
      </View>
    );
  }

  const inRows = book ? Object.entries(IN_LABELS).filter(([k]) => Number(book.cash_in[k] ?? 0) !== 0) : [];
  const outRows = book ? Object.entries(OUT_LABELS).filter(([k]) => Number(book.cash_out[k] ?? 0) !== 0) : [];
  const diff = book?.difference != null ? Number(book.difference) : null;

  return (
    <ScrollView contentContainerStyle={formStyles.container}>
      <View style={[formStyles.rowBetween, { marginBottom: theme.spacing.md }]}>
        <Button title="‹" size="sm" variant="outline" onPress={() => shiftDay(-1)} />
        <Text style={{ fontSize: 16, fontWeight: "600", color: theme.colors.text }}>
          {isToday ? "Today" : day.toLocaleDateString()}
        </Text>
        <Button title="›" size="sm" variant="outline" onPress={() => shiftDay(1)} disabled={isToday} />
      </View>

      {error ? <Text style={[formStyles.hint, { color: theme.colors.error }]}>{error}</Text> : null}
      {!book ? (
        !error && <Text style={formStyles.muted}>Loading...</Text>
      ) : (
        <>
          <View style={formStyles.card}>
            <View style={formStyles.rowBetween}>
              <Text style={formStyles.muted}>Opening cash</Text>
              <Text style={{ fontWeight: "600", color: theme.colors.text }}>{formatCurrency(book.opening)}</Text>
            </View>
            <Text style={[formStyles.hint, { marginBottom: 0 }]}>
              {book.opening_from === "entered"
                ? "Entered for this day."
                : book.opening_from === "last_count"
                  ? "From the last cash count."
                  : "Not set. Enter the cash in the drawer at the start of the day."}
            </Text>
            {showOpening ? (
              <View style={{ flexDirection: "row", gap: 8, marginTop: theme.spacing.sm, alignItems: "center" }}>
                <TextInput
                  style={[formStyles.input, { flex: 1, marginBottom: 0 }]}
                  keyboardType="decimal-pad"
                  placeholder="Opening cash (Rs.)"
                  value={opening}
                  onChangeText={setOpening}
                />
                <Button
                  title="Save"
                  size="sm"
                  loading={busy}
                  onPress={() => addEntry("opening", opening, null, () => { setOpening(""); setShowOpening(false); })}
                />
              </View>
            ) : (
              <Pressable onPress={() => setShowOpening(true)} hitSlop={6} style={{ marginTop: theme.spacing.sm }}>
                <Text style={{ color: theme.colors.primary, fontWeight: "600" }}>Set opening cash</Text>
              </Pressable>
            )}
          </View>

          <Text style={formStyles.sectionTitle}>Cash in</Text>
          <View style={[formStyles.card, { gap: 6 }]}>
            {inRows.length === 0 ? (
              <Text style={formStyles.muted}>No cash came in.</Text>
            ) : (
              inRows.map(([k, label]) => (
                <View key={k} style={formStyles.rowBetween}>
                  <Text style={{ color: theme.colors.text, flex: 1 }}>{label}</Text>
                  <Text style={{ color: theme.colors.success }}>{`+ ${formatCurrency(book.cash_in[k])}`}</Text>
                </View>
              ))
            )}
          </View>

          <Text style={formStyles.sectionTitle}>Cash out</Text>
          <View style={[formStyles.card, { gap: 6 }]}>
            {outRows.length === 0 ? (
              <Text style={formStyles.muted}>No cash went out.</Text>
            ) : (
              outRows.map(([k, label]) => (
                <View key={k} style={formStyles.rowBetween}>
                  <Text style={{ color: theme.colors.text, flex: 1 }}>{label}</Text>
                  <Text style={{ color: theme.colors.error }}>{`- ${formatCurrency(book.cash_out[k])}`}</Text>
                </View>
              ))
            )}
          </View>
          <Text style={formStyles.hint}>Only cash is counted here. Card, bank and online money is not in the drawer.</Text>

          <View style={[formStyles.card, { marginTop: theme.spacing.sm }]}>
            <Text style={formStyles.label}>Should be in the drawer</Text>
            <Text style={formStyles.big}>{formatCurrency(book.expected)}</Text>
            {book.counted != null && (
              <>
                <View style={[formStyles.rowBetween, { marginTop: theme.spacing.sm }]}>
                  <Text style={formStyles.muted}>Counted</Text>
                  <Text style={{ fontWeight: "600", color: theme.colors.text }}>{formatCurrency(book.counted)}</Text>
                </View>
                {diff != null && (
                  <Text
                    style={{
                      marginTop: 4,
                      fontWeight: "700",
                      color: Math.abs(diff) < 0.5 ? theme.colors.success : diff < 0 ? theme.colors.error : theme.colors.warning,
                    }}
                  >
                    {Math.abs(diff) < 0.5
                      ? "Cash matches."
                      : diff < 0
                        ? `Short by ${formatCurrency(-diff)}`
                        : `Extra ${formatCurrency(diff)}`}
                  </Text>
                )}
              </>
            )}
          </View>

          <Text style={formStyles.sectionTitle}>Count the cash</Text>
          <View style={{ flexDirection: "row", gap: 8, alignItems: "center" }}>
            <TextInput
              style={[formStyles.input, { flex: 1, marginBottom: 0 }]}
              keyboardType="decimal-pad"
              placeholder="Cash in the drawer now (Rs.)"
              value={counted}
              onChangeText={setCounted}
            />
            <Button title="Save count" size="sm" loading={busy} onPress={() => addEntry("count", counted, null, () => setCounted(""))} />
          </View>
          <Text style={[formStyles.hint, { marginTop: 4 }]}>The last count of a day is the next day&apos;s opening cash.</Text>

          {isOwner && (
            <>
              <Text style={formStyles.sectionTitle}>Take out or put in money</Text>
              <SegmentedControl
                options={[
                  { label: "Take out (home / owner)", value: "withdrawal" },
                  { label: "Put in", value: "deposit" },
                ]}
                value={moveKind}
                onChange={setMoveKind}
              />
              <TextInput
                style={formStyles.input}
                keyboardType="decimal-pad"
                placeholder="Amount (Rs.) *"
                value={moveAmount}
                onChangeText={setMoveAmount}
              />
              <TextInput style={formStyles.input} placeholder="Note (optional)" value={moveNote} onChangeText={setMoveNote} />
              <Button
                title={moveKind === "withdrawal" ? "Save money taken out" : "Save money put in"}
                loading={busy}
                onPress={() =>
                  addEntry(moveKind, moveAmount, moveNote.trim() || null, () => {
                    setMoveAmount("");
                    setMoveNote("");
                  })
                }
              />
              <Text style={[formStyles.hint, { marginTop: 4 }]}>Money the owner takes home is not an expense and does not lower profit.</Text>
            </>
          )}

          {book.entries.length > 0 && (
            <>
              <Text style={formStyles.sectionTitle}>Entries</Text>
              <View style={[formStyles.card, { gap: 8 }]}>
                {book.entries.map((e) => (
                  <View key={e.id} style={formStyles.rowBetween}>
                    <View style={{ flex: 1 }}>
                      <Text style={{ color: theme.colors.text }}>{ENTRY_LABELS[e.kind] ?? e.kind}</Text>
                      <Text style={formStyles.muted}>
                        {new Date(e.created_at).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })}
                        {e.note ? ` · ${e.note}` : ""}
                      </Text>
                    </View>
                    <Text style={{ fontWeight: "600", color: theme.colors.text }}>{formatCurrency(e.amount)}</Text>
                    {isOwner && (
                      <Pressable onPress={() => removeEntry(e.id)} hitSlop={8}>
                        <Text style={{ color: theme.colors.error }}>✕</Text>
                      </Pressable>
                    )}
                  </View>
                ))}
              </View>
            </>
          )}
        </>
      )}
    </ScrollView>
  );
}
