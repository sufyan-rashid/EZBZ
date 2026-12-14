import { useCallback, useState } from "react";
import { useFocusEffect } from "expo-router";
import { View, Pressable, StyleSheet } from "react-native";
import { Text } from "./translated";
import { BarcodeField } from "./barcode-scanner";
import { Button } from "./button";
import { supabase } from "../lib/supabase";
import { showAlert } from "../lib/alert";
import { theme } from "../lib/theme";

type Row = { id: string; code: string };

// The same item often comes in boxes with different barcodes (another batch
// or company). Each one can be added here; scanning any of them finds this
// product. Changes save straight away.
export function ExtraBarcodes({ productId, editable }: { productId: string; editable: boolean }) {
  const [rows, setRows] = useState<Row[]>([]);
  const [adding, setAdding] = useState(false);
  const [code, setCode] = useState("");
  const [saving, setSaving] = useState(false);

  const load = useCallback(async () => {
    const { data } = await supabase
      .from("product_barcodes")
      .select("id, code")
      .eq("product_id", productId)
      .order("created_at");
    setRows((data as Row[] | null) ?? []);
  }, [productId]);

  useFocusEffect(
    useCallback(() => {
      load();
    }, [load]),
  );

  async function add(value = code) {
    if (!value.trim()) return showAlert("Barcode", "Scan or type a barcode.");
    setSaving(true);
    const { error } = await supabase.rpc("add_product_barcode", { p_product_id: productId, p_code: value });
    setSaving(false);
    if (error) return showAlert("Barcode not added", error.message);
    setCode("");
    setAdding(false);
    load();
  }

  function remove(row: Row) {
    showAlert("Remove barcode?", `Scanning ${row.code} will no longer find this product.`, [
      { text: "Cancel", style: "cancel" },
      {
        text: "Remove",
        style: "destructive",
        onPress: async () => {
          const { error } = await supabase.rpc("remove_product_barcode", { p_id: row.id });
          if (error) showAlert("Error", error.message);
          else load();
        },
      },
    ]);
  }

  if (!editable && rows.length === 0) return null;

  return (
    <View style={styles.box}>
      <Text style={styles.title}>Other box barcodes</Text>
      {rows.length === 0 && !adding ? (
        <Text style={styles.hint}>Same item in a box with a different barcode? Add it here.</Text>
      ) : null}
      {rows.map((r) => (
        <View key={r.id} style={styles.row}>
          <Text style={styles.code}>{r.code}</Text>
          {editable && (
            <Pressable onPress={() => remove(r)} hitSlop={8}>
              <Text style={styles.remove}>Remove</Text>
            </Pressable>
          )}
        </View>
      ))}
      {editable &&
        (adding ? (
          <View style={{ marginTop: theme.spacing.sm }}>
            <BarcodeField value={code} onChangeText={setCode} />
            <View style={{ flexDirection: "row", gap: theme.spacing.sm }}>
              <Button title={saving ? "Adding..." : "Add"} size="sm" loading={saving} onPress={() => add()} style={{ flex: 1 }} />
              <Button
                title="Cancel"
                size="sm"
                variant="ghost"
                onPress={() => {
                  setAdding(false);
                  setCode("");
                }}
                style={{ flex: 1 }}
              />
            </View>
          </View>
        ) : (
          <Pressable onPress={() => setAdding(true)} style={{ marginTop: 6 }}>
            <Text style={styles.addLink}>+ Add another barcode</Text>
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
  hint: { color: theme.colors.muted, fontSize: 12 },
  row: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    paddingVertical: 8,
    borderBottomWidth: 1,
    borderBottomColor: theme.colors.border,
  },
  code: { color: theme.colors.text, fontFamily: "monospace" },
  remove: { color: theme.colors.error, fontWeight: "600" },
  addLink: { color: theme.colors.primary, fontWeight: "600" },
});
