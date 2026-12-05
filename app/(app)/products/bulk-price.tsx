import { useRouter } from "expo-router";
import { useEffect, useState } from "react";
import { ScrollView, View } from "react-native";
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

const ROUNDING = [
  { label: "Rs 1", value: "1" },
  { label: "Rs 5", value: "5" },
  { label: "Rs 10", value: "10" },
] as const;

// Prices go up with inflation: raise (or lower) every price, or one
// category's, by a percentage in one step.
export default function BulkPrice() {
  const { business, permissions } = useBusiness();
  const router = useRouter();
  const [categories, setCategories] = useState<{ id: string; name: string }[]>([]);
  const [category, setCategory] = useState("");
  const [direction, setDirection] = useState<"up" | "down">("up");
  const [percent, setPercent] = useState("");
  const [roundTo, setRoundTo] = useState<"1" | "5" | "10">("1");
  const [sample, setSample] = useState<{ name: string; selling_price: number; category_id: string | null }[]>([]);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!business) return;
    supabase.from("product_categories").select("id, name").eq("business_id", business.id).order("name").then(({ data }) => setCategories(data ?? []));
    supabase
      .from("products")
      .select("name, selling_price, category_id")
      .eq("business_id", business.id)
      .eq("is_active", true)
      .order("name")
      .then(({ data }) => setSample(data ?? []));
  }, [business?.id]);

  const pct = (parseFloat(percent) || 0) * (direction === "down" ? -1 : 1);
  const step = parseFloat(roundTo);
  const affected = sample.filter((p) => !category || p.category_id === category);
  const preview = affected.slice(0, 5).map((p) => ({
    name: p.name,
    from: Number(p.selling_price),
    to: Math.max(Math.round((Number(p.selling_price) * (1 + pct / 100)) / step) * step, 0),
  }));

  async function apply() {
    if (!business) return;
    if (!(Math.abs(pct) > 0)) return showAlert("Percent", "Enter by how much prices should change.");
    showAlert(
      "Change prices?",
      `${affected.length} products will change by ${pct > 0 ? "+" : ""}${pct}%. Pack prices change too.`,
      [
        { text: "Cancel", style: "cancel" },
        {
          text: "Change",
          onPress: async () => {
            setSaving(true);
            const { data, error } = await supabase.rpc("bulk_update_prices", {
              p_business_id: business.id,
              p_category_id: category || null,
              p_percent: pct,
              p_round_to: step,
            });
            setSaving(false);
            if (error) return showAlert("Error", error.message);
            showAlert("Done", `${data ?? 0} prices updated.`);
            router.back();
          },
        },
      ],
    );
  }

  if (!can(permissions, "products", "edit")) {
    return (
      <View style={formStyles.centered}>
        <Text style={formStyles.muted}>You don&apos;t have permission to change prices.</Text>
      </View>
    );
  }

  return (
    <ScrollView contentContainerStyle={formStyles.container}>
      <Text style={formStyles.label}>Which products</Text>
      <SegmentedControl
        options={[{ label: "All products", value: "" }, ...categories.map((c) => ({ label: c.name, value: c.id }))]}
        value={category}
        onChange={setCategory}
      />
      <Text style={formStyles.label}>Change</Text>
      <SegmentedControl
        options={[
          { label: "Increase", value: "up" },
          { label: "Decrease", value: "down" },
        ]}
        value={direction}
        onChange={setDirection}
      />
      <TextInput style={formStyles.input} placeholder="By how many % (e.g. 10)" keyboardType="decimal-pad" value={percent} onChangeText={setPercent} />
      <Text style={formStyles.label}>Round new prices to the nearest</Text>
      <SegmentedControl options={ROUNDING} value={roundTo} onChange={setRoundTo} />

      {preview.length > 0 && Math.abs(pct) > 0 && (
        <View style={formStyles.card}>
          <Text style={[formStyles.label, { marginBottom: 8 }]}>{`Preview (${affected.length} products)`}</Text>
          {preview.map((p) => (
            <View key={p.name} style={[formStyles.rowBetween, { paddingVertical: 4 }]}>
              <Text style={{ color: theme.colors.text, flex: 1 }} numberOfLines={1}>{p.name}</Text>
              <Text style={formStyles.muted}>{`${formatCurrency(p.from)} → ${formatCurrency(p.to)}`}</Text>
            </View>
          ))}
        </View>
      )}
      <Button title={saving ? "Saving..." : "Change prices"} onPress={apply} loading={saving} />
    </ScrollView>
  );
}
