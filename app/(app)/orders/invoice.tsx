import { useEffect, useRef, useState } from "react";
import { Pressable, ScrollView, StyleSheet, View } from "react-native";
import { useRouter } from "expo-router";
import { Text, TextInput } from "../../../src/components/translated";
import { Button } from "../../../src/components/button";
import { SegmentedControl } from "../../../src/components/segmented-control";
import { useBusiness } from "../../../src/hooks/useBusiness";
import { useNetwork } from "../../../src/hooks/useNetwork";
import { useSubscription } from "../../../src/hooks/useSubscription";
import { showAlert } from "../../../src/lib/alert";
import { formatCurrency } from "../../../src/lib/currency";
import { formStyles } from "../../../src/lib/formStyles";
import { newLocalId } from "../../../src/lib/offlineQueue";
import { can } from "../../../src/lib/permissions";
import { supabase } from "../../../src/lib/supabase";
import { theme } from "../../../src/lib/theme";
import { useT } from "../../../src/lib/i18n";

// A bill typed by hand: any names and prices, no products or stock. For
// tailors, mechanics, caterers and anyone who sells a service.

type Line = { key: string; description: string; quantity: string; price: string };
type Customer = { id: string; name: string; phone: string | null };

const METHODS = [
  { label: "Cash", value: "cash" },
  { label: "Bank", value: "bank" },
  { label: "Online", value: "online" },
] as const;
type Method = (typeof METHODS)[number]["value"];

const newLine = (): Line => ({ key: newLocalId(), description: "", quantity: "1", price: "" });
const num = (s: string) => {
  const n = parseFloat(s.replace(/,/g, ""));
  return Number.isFinite(n) ? n : 0;
};
const round2 = (n: number) => Math.round(n * 100) / 100;

export default function NewInvoice() {
  const router = useRouter();
  const t = useT();
  const { business, permissions } = useBusiness();
  const { hasModule } = useSubscription();
  const { isConnected } = useNetwork();
  const khataOn = hasModule("khata");

  const [lines, setLines] = useState<Line[]>([newLine()]);
  const [customers, setCustomers] = useState<Customer[]>([]);
  const [customer, setCustomer] = useState<Customer | null>(null);
  const [name, setName] = useState("");
  const [phone, setPhone] = useState("");
  const [discountType, setDiscountType] = useState<"flat" | "percentage">("flat");
  const [discountValue, setDiscountValue] = useState("");
  const [paid, setPaid] = useState("");
  const [method, setMethod] = useState<Method>("cash");
  const [notes, setNotes] = useState("");
  const [saving, setSaving] = useState(false);
  // One id per bill, so a double tap or a retry never saves it twice.
  const clientRef = useRef(newLocalId());

  const businessId = business?.id;
  useEffect(() => {
    if (!businessId || !khataOn) return;
    supabase
      .from("customers")
      .select("id, name, phone")
      .eq("business_id", businessId)
      .order("name")
      .then(({ data }) => setCustomers((data as Customer[] | null) ?? []));
  }, [businessId, khataOn]);

  const subtotal = round2(lines.reduce((sum, l) => sum + round2(num(l.quantity) * num(l.price)), 0));
  const discountNum = num(discountValue);
  const discount = round2(discountType === "percentage" ? (subtotal * Math.min(discountNum, 100)) / 100 : Math.min(discountNum, subtotal));
  const total = Math.max(0, round2(subtotal - discount));
  const paidNum = paid.trim() === "" ? total : round2(num(paid));
  const due = Math.max(0, round2(total - paidNum));

  const q = name.trim().toLowerCase();
  const matches =
    khataOn && !customer && q.length > 0
      ? customers.filter((c) => c.name.toLowerCase().includes(q) || (c.phone ?? "").includes(q)).slice(0, 5)
      : [];

  function updateLine(key: string, patch: Partial<Line>) {
    setLines((ls) => ls.map((l) => (l.key === key ? { ...l, ...patch } : l)));
  }

  async function save() {
    if (!business) return;
    if (!isConnected) {
      showAlert("No internet", "Bills need internet to save. Try again when you're online.");
      return;
    }
    const filled = lines.filter((l) => l.description.trim() || l.price.trim());
    if (filled.length === 0) {
      showAlert("Missing info", "Add at least one line to the bill.");
      return;
    }
    for (const l of filled) {
      if (!l.description.trim()) {
        showAlert("Missing info", "Every line needs a name.");
        return;
      }
      if (!(num(l.quantity) > 0)) {
        showAlert("Missing info", t("The quantity of {name} must be more than 0.").replace("{name}", l.description.trim()));
        return;
      }
      if (l.price.trim() === "" || num(l.price) < 0) {
        showAlert("Missing info", t("Enter the price of {name}.").replace("{name}", l.description.trim()));
        return;
      }
    }
    if (!(total > 0)) {
      showAlert("Missing info", "The bill total must be more than 0.");
      return;
    }
    if (paidNum < 0 || paidNum > total) {
      showAlert("Check the amount", "The amount paid can't be more than the bill total.");
      return;
    }

    let customerId = customer?.id ?? null;
    if (due > 0 && !customerId) {
      if (!khataOn) {
        showAlert("Full payment needed", "Without the khata module a bill must be paid in full.");
        return;
      }
      if (!name.trim()) {
        showAlert("Missing info", "Write the customer's name to leave money unpaid.");
        return;
      }
      if (!can(permissions, "customers", "add")) {
        showAlert("Missing info", "Choose a customer from the khata to leave money unpaid.");
        return;
      }
      const ok = await new Promise<boolean>((resolve) =>
        showAlert(
          "Add to khata?",
          t("{name} will be added to the khata with {amount} udhaar.")
            .replace("{name}", name.trim())
            .replace("{amount}", formatCurrency(due)),
          [
            { text: "Cancel", style: "cancel", onPress: () => resolve(false) },
            { text: "Add", onPress: () => resolve(true) },
          ],
        ),
      );
      if (!ok) return;
    }

    setSaving(true);
    if (due > 0 && !customerId) {
      const { data, error } = await supabase
        .from("customers")
        .insert({ business_id: business.id, name: name.trim(), phone: phone.trim() || null })
        .select("id, name, phone")
        .single();
      if (error || !data) {
        setSaving(false);
        showAlert("Error", error?.message ?? "Could not add the customer.");
        return;
      }
      customerId = data.id;
      setCustomer(data as Customer);
    }

    const { data: orderId, error } = await supabase.rpc("create_invoice", {
      p_business_id: business.id,
      p_customer_id: customerId,
      p_bill_to: customerId ? null : [name.trim(), phone.trim()].filter(Boolean).join(" · ") || null,
      p_lines: filled.map((l) => ({ description: l.description.trim(), quantity: num(l.quantity), unit_price: num(l.price) })),
      p_discount_type: discountType,
      p_discount_value: discountNum,
      p_amount_paid: paidNum,
      p_payment_method: method,
      p_notes: notes.trim() || null,
      p_client_ref: clientRef.current,
    });
    setSaving(false);
    if (error || !orderId) {
      showAlert("Error", error?.message ?? "Could not save the bill.");
      return;
    }
    // The bill's page has Print, PDF and WhatsApp.
    router.replace(`/(app)/orders/${orderId}`);
  }

  if (!can(permissions, "orders", "add")) {
    return (
      <View style={formStyles.centered}>
        <Text style={formStyles.muted}>You don&apos;t have permission to make bills.</Text>
      </View>
    );
  }
  if (!hasModule("invoice")) {
    return (
      <View style={formStyles.centered}>
        <Text style={formStyles.muted}>Bills are not part of your plan. Contact EZBZ to turn them on.</Text>
      </View>
    );
  }

  return (
    <ScrollView style={formStyles.screen} contentContainerStyle={formStyles.container} keyboardShouldPersistTaps="handled">
      <Text style={formStyles.label}>Customer</Text>
      {customer ? (
        <View style={[formStyles.card, formStyles.rowBetween]}>
          <View style={{ flex: 1 }}>
            <Text style={styles.strong}>{customer.name}</Text>
            {customer.phone ? <Text style={formStyles.muted}>{customer.phone}</Text> : null}
          </View>
          <Pressable onPress={() => setCustomer(null)} hitSlop={8}>
            <Text style={styles.link}>Change</Text>
          </Pressable>
        </View>
      ) : (
        <>
          <TextInput
            style={formStyles.input}
            placeholder={khataOn ? "Name (search the khata or type a new one)" : "Customer name (optional)"}
            value={name}
            onChangeText={setName}
          />
          {matches.length > 0 && (
            <View style={styles.results}>
              {matches.map((c) => (
                <Pressable
                  key={c.id}
                  style={styles.resultRow}
                  onPress={() => {
                    setCustomer(c);
                    setName("");
                    setPhone("");
                  }}
                >
                  <Text>
                    {c.name}
                    {c.phone ? ` · ${c.phone}` : ""}
                  </Text>
                </Pressable>
              ))}
            </View>
          )}
          <TextInput
            style={formStyles.input}
            placeholder="Phone (optional)"
            keyboardType="phone-pad"
            value={phone}
            onChangeText={setPhone}
          />
        </>
      )}

      <Text style={formStyles.sectionTitle}>Items</Text>
      {lines.map((l, i) => {
        const lineTotal = round2(num(l.quantity) * num(l.price));
        return (
          <View key={l.key} style={formStyles.card}>
            <View style={formStyles.rowBetween}>
              <TextInput
                style={[formStyles.input, styles.flex, styles.tight]}
                placeholder={i === 0 ? "e.g. Shirt stitching" : "Item or work"}
                value={l.description}
                onChangeText={(v) => updateLine(l.key, { description: v })}
              />
              {lines.length > 1 && (
                <Pressable onPress={() => setLines((ls) => ls.filter((x) => x.key !== l.key))} hitSlop={8}>
                  <Text style={styles.remove}>✕</Text>
                </Pressable>
              )}
            </View>
            <View style={styles.row}>
              <View style={styles.qty}>
                <Text style={formStyles.label}>Qty</Text>
                <TextInput
                  style={[formStyles.input, styles.tight]}
                  keyboardType="decimal-pad"
                  value={l.quantity}
                  onChangeText={(v) => updateLine(l.key, { quantity: v })}
                />
              </View>
              <View style={styles.flex}>
                <Text style={formStyles.label}>Price (Rs)</Text>
                <TextInput
                  style={[formStyles.input, styles.tight]}
                  keyboardType="decimal-pad"
                  placeholder="0"
                  value={l.price}
                  onChangeText={(v) => updateLine(l.key, { price: v })}
                />
              </View>
              <View style={styles.lineTotal}>
                <Text style={formStyles.label}>Total</Text>
                <Text style={styles.strong}>{formatCurrency(lineTotal)}</Text>
              </View>
            </View>
          </View>
        );
      })}
      <Button title="+ Add line" variant="outline" onPress={() => setLines((ls) => [...ls, newLine()])} />

      <Text style={formStyles.sectionTitle}>Discount</Text>
      <View style={styles.row}>
        <SegmentedControl
          options={[
            { label: "Rs", value: "flat" },
            { label: "%", value: "percentage" },
          ]}
          value={discountType}
          onChange={setDiscountType}
        />
        <TextInput
          style={[formStyles.input, styles.flex, styles.tight]}
          keyboardType="decimal-pad"
          placeholder="0"
          value={discountValue}
          onChangeText={setDiscountValue}
        />
      </View>

      <View style={[formStyles.card, { marginTop: theme.spacing.md }]}>
        <View style={formStyles.rowBetween}>
          <Text style={formStyles.muted}>Subtotal</Text>
          <Text>{formatCurrency(subtotal)}</Text>
        </View>
        {discount > 0 && (
          <View style={formStyles.rowBetween}>
            <Text style={formStyles.muted}>Discount</Text>
            <Text>-{formatCurrency(discount)}</Text>
          </View>
        )}
        <View style={[formStyles.rowBetween, { marginTop: theme.spacing.xs }]}>
          <Text style={styles.strong}>Total</Text>
          <Text style={formStyles.big}>{formatCurrency(total)}</Text>
        </View>
      </View>

      <Text style={formStyles.label}>Amount paid (Rs)</Text>
      <TextInput
        style={formStyles.input}
        keyboardType="decimal-pad"
        placeholder={`${total}`}
        value={paid}
        onChangeText={setPaid}
      />
      {due > 0 && (
        <Text style={[formStyles.hint, { color: theme.colors.warning }]}>
          {khataOn ? t("{amount} will go to the khata as udhaar.").replace("{amount}", formatCurrency(due)) : "Without the khata module a bill must be paid in full."}
        </Text>
      )}
      <SegmentedControl options={[...METHODS]} value={method} onChange={setMethod} />

      <TextInput
        style={[formStyles.input, { marginTop: theme.spacing.md, height: 70 }]}
        placeholder="Notes (optional)"
        multiline
        value={notes}
        onChangeText={setNotes}
      />

      <Button title="Save bill" loading={saving} onPress={save} />
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: "row", alignItems: "center", gap: theme.spacing.sm },
  flex: { flex: 1 },
  tight: { marginBottom: 0 },
  qty: { width: 70 },
  lineTotal: { minWidth: 90, alignItems: "flex-end" },
  strong: { fontWeight: "600", color: theme.colors.text },
  link: { color: theme.colors.primary, fontWeight: "600" },
  remove: { color: theme.colors.error, fontSize: 18, paddingHorizontal: theme.spacing.xs },
  results: {
    marginTop: -8,
    marginBottom: theme.spacing.md,
    borderWidth: 1,
    borderColor: theme.colors.border,
    borderRadius: theme.radius.md,
    backgroundColor: theme.colors.surface,
  },
  resultRow: { padding: theme.spacing.md, borderBottomWidth: 1, borderBottomColor: theme.colors.border },
});
