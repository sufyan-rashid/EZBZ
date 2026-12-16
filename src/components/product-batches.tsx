import { useCallback, useState } from "react";
import { View, Pressable, StyleSheet } from "react-native";
import { useFocusEffect } from "expo-router";
import { Text, TextInput } from "./translated";
import { Button } from "./button";
import { supabase } from "../lib/supabase";
import { showAlert } from "../lib/alert";
import { theme } from "../lib/theme";
import { formatQuantity, splitPacks, type ProductUnitInfo } from "../lib/units";
import { daysLeft, expiryLabel, formatExpiry, parseExpiry, type BatchRow } from "../lib/expiry";

// Under an expiry field: the full date it was read as, and how long is left,
// so "06/27" is plainly June 2027 and not the 6th of something.
export function ExpiryHint({ text }: { text: string }) {
  if (!text.trim()) return null;
  const iso = parseExpiry(text);
  if (!iso) return <Text style={[styles.hintLine, { color: theme.colors.error }]}>Write it like 06/2027</Text>;
  const [y, m, d] = iso.split("-");
  return (
    <View style={{ flexDirection: "row", flexWrap: "wrap", columnGap: 6 }}>
      <Text style={styles.hintLine}>{`Until ${d}/${m}/${y}`}</Text>
      <Text style={styles.hintLine}>{expiryLabel(iso)}</Text>
    </View>
  );
}

type Form = { id: string | null; batchNo: string; expiry: string; packs: string; loose: string };
const EMPTY: Form = { id: null, batchNo: "", expiry: "", packs: "", loose: "" };

// A medicine's batches with their expiry dates. Stock that came in through
// New Purchase is listed here by itself; stock already in the shop can be
// added by hand. What is left of each batch follows the product's stock (the
// batch that expires first is taken to be sold first).
export function ProductBatches({
  businessId,
  productId,
  info,
  alertDays,
  editable,
}: {
  businessId: string;
  productId: string;
  info: ProductUnitInfo;
  alertDays: number;
  editable: boolean;
}) {
  const [rows, setRows] = useState<BatchRow[]>([]);
  const [form, setForm] = useState<Form | null>(null);
  const [saving, setSaving] = useState(false);
  const [showOld, setShowOld] = useState(false);
  const isPack = info.unit_type === "pack" && !!info.pack_size;

  const load = useCallback(async () => {
    const { data } = await supabase.rpc("get_batch_stock", { p_business_id: businessId, p_product_id: productId });
    setRows((data as BatchRow[] | null) ?? []);
  }, [businessId, productId]);

  useFocusEffect(
    useCallback(() => {
      load();
    }, [load]),
  );

  function edit(r: BatchRow) {
    const q = Number(r.quantity);
    const split = isPack ? splitPacks(q, info.pack_size!) : { packs: q, loose: 0 };
    setForm({
      id: r.id,
      batchNo: r.batch_no ?? "",
      expiry: formatExpiry(r.expiry_date),
      packs: String(split.packs),
      loose: split.loose ? String(split.loose) : "",
    });
  }

  async function save() {
    if (!form) return;
    const expiry = parseExpiry(form.expiry);
    if (!expiry) return showAlert("Expiry", "Write the expiry date like 06/2027.");
    const packs = Number(form.packs || 0);
    const loose = Number(form.loose || 0);
    const qty = isPack ? packs * info.pack_size! + loose : packs;
    if (!(qty > 0)) return showAlert("Quantity", "Enter how much of this batch you have.");
    setSaving(true);
    const { error } = form.id
      ? await supabase.rpc("update_product_batch", { p_id: form.id, p_expiry: expiry, p_quantity: qty, p_batch_no: form.batchNo })
      : await supabase.rpc("add_product_batch", { p_product_id: productId, p_expiry: expiry, p_quantity: qty, p_batch_no: form.batchNo });
    setSaving(false);
    if (error) return showAlert("Batch not saved", error.message);
    setForm(null);
    load();
  }

  function remove(id: string) {
    showAlert("Remove batch?", "Only the batch record is removed. Stock does not change.", [
      { text: "Cancel", style: "cancel" },
      {
        text: "Remove",
        style: "destructive",
        onPress: async () => {
          const { error } = await supabase.rpc("remove_product_batch", { p_id: id });
          if (error) showAlert("Error", error.message);
          setForm(null);
          load();
        },
      },
    ]);
  }

  const inStock = rows.filter((r) => Number(r.remaining) > 0);
  const used = rows.filter((r) => Number(r.remaining) <= 0);
  if (!editable && rows.length === 0) return null;

  return (
    <View style={styles.box}>
      <Text style={styles.title}>Batches and expiry</Text>
      {rows.length === 0 && !form && (
        <Text style={styles.hint}>No batches yet. They are added when stock comes in (New Purchase), or add one here.</Text>
      )}
      {[...inStock, ...(showOld ? used : [])].map((r) => {
        const n = daysLeft(r.expiry_date);
        const color = n < 0 ? theme.colors.error : n <= alertDays ? "#B45309" : theme.colors.text;
        const left = Number(r.remaining);
        return (
          <Pressable key={r.id} style={styles.row} onPress={() => editable && edit(r)} disabled={!editable}>
            <View style={{ flex: 1, minWidth: 0 }}>
              <View style={{ flexDirection: "row", gap: 8, alignItems: "baseline" }}>
                <Text style={[styles.expiry, { color }]}>{formatExpiry(r.expiry_date)}</Text>
                <Text style={[styles.sub, { color }]}>{expiryLabel(r.expiry_date)}</Text>
              </View>
              <Text style={styles.sub}>
                {`${r.batch_no ? `Batch ${r.batch_no} · ` : ""}${left > 0 ? `Left: ${formatQuantity(left, info)}` : "Sold out"}`}
              </Text>
            </View>
            {editable && <Text style={styles.link}>Edit</Text>}
          </Pressable>
        );
      })}
      {used.length > 0 && (
        <Pressable onPress={() => setShowOld((v) => !v)} style={{ marginTop: 6 }}>
          <Text style={styles.muted}>{showOld ? "Hide sold-out batches" : `Show sold-out batches (${used.length})`}</Text>
        </Pressable>
      )}

      {editable &&
        (form ? (
          <View style={styles.form}>
            <View style={styles.formRow}>
              <TextInput
                style={[styles.input, { flex: 1 }]}
                placeholder="Batch no. (optional)"
                autoCapitalize="characters"
                value={form.batchNo}
                onChangeText={(v) => setForm({ ...form, batchNo: v })}
              />
              <View style={{ flex: 1 }}>
                <TextInput
                  style={styles.input}
                  placeholder="Expiry, e.g. 06/2027"
                  keyboardType="numbers-and-punctuation"
                  value={form.expiry}
                  onChangeText={(v) => setForm({ ...form, expiry: v })}
                />
                <ExpiryHint text={form.expiry} />
              </View>
            </View>
            <View style={styles.formRow}>
              <TextInput
                style={[styles.input, { flex: 1 }]}
                placeholder={isPack ? "Packs" : "Quantity"}
                keyboardType="decimal-pad"
                value={form.packs}
                onChangeText={(v) => setForm({ ...form, packs: v })}
              />
              {isPack && (
                <TextInput
                  style={[styles.input, { flex: 1 }]}
                  placeholder={`Loose ${info.unit || "units"}`}
                  keyboardType="number-pad"
                  value={form.loose}
                  onChangeText={(v) => setForm({ ...form, loose: v })}
                />
              )}
            </View>
            <Text style={styles.hint}>How much of this batch you have now. Stock itself does not change.</Text>
            <View style={styles.formRow}>
              <Button title={saving ? "Saving..." : "Save"} size="sm" loading={saving} onPress={save} style={{ flex: 1 }} />
              {form.id ? (
                <Button title="Remove" size="sm" variant="ghost" onPress={() => remove(form.id!)} style={{ flex: 1 }} />
              ) : null}
              <Button title="Cancel" size="sm" variant="ghost" onPress={() => setForm(null)} style={{ flex: 1 }} />
            </View>
          </View>
        ) : (
          <Pressable onPress={() => setForm(EMPTY)} style={{ marginTop: 8 }}>
            <Text style={styles.link}>+ Add a batch</Text>
          </Pressable>
        ))}
    </View>
  );
}

const styles = StyleSheet.create({
  box: {
    borderWidth: 1,
    borderColor: theme.colors.border,
    borderRadius: theme.radius.md,
    padding: theme.spacing.md,
    marginBottom: theme.spacing.md,
    backgroundColor: theme.colors.surface,
  },
  title: { fontWeight: "700", color: theme.colors.text, marginBottom: 4 },
  hint: { color: theme.colors.muted, fontSize: 12, marginBottom: 6 },
  muted: { color: theme.colors.muted, fontSize: 12 },
  hintLine: { color: theme.colors.muted, fontSize: 12, marginTop: -4, marginBottom: 6 },
  row: {
    flexDirection: "row",
    alignItems: "center",
    gap: theme.spacing.sm,
    paddingVertical: 8,
    borderBottomWidth: 1,
    borderBottomColor: theme.colors.border,
  },
  expiry: { fontWeight: "600" },
  sub: { color: theme.colors.muted, fontSize: 12, marginTop: 2 },
  link: { color: theme.colors.primary, fontWeight: "600" },
  form: { marginTop: theme.spacing.sm },
  formRow: { flexDirection: "row", gap: theme.spacing.sm },
  input: {
    borderWidth: 1,
    borderColor: theme.colors.border,
    borderRadius: theme.radius.md,
    padding: 10,
    marginBottom: theme.spacing.sm,
    backgroundColor: theme.colors.background,
    minWidth: 0,
  },
});
