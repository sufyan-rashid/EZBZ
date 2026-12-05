import { View, Pressable, StyleSheet } from "react-native";
import { Text, TextInput } from "./translated";
import {
  FEATURE_ACTIONS,
  FEATURE_LABELS,
  GranularPermissions,
  PermissionAction,
} from "../lib/permissions";
import { theme } from "../lib/theme";

const ACTIONS: { key: PermissionAction; label: string }[] = [
  { key: "view", label: "View" },
  { key: "add", label: "Add" },
  { key: "edit", label: "Edit" },
  { key: "delete", label: "Del" },
];

type Props = {
  permissions: GranularPermissions;
  onChange: (permissions: GranularPermissions) => void;
};

export function PermissionsGrid({ permissions, onChange }: Props) {
  function toggle(feature: string, action: PermissionAction) {
    const current = !!permissions[feature]?.[action];
    onChange({
      ...permissions,
      [feature]: { ...permissions[feature], [action]: !current },
    });
  }

  return (
    <View>
      <View style={styles.row}>
        <View style={styles.featureCell} />
        {ACTIONS.map((a) => (
          <Text key={a.key} style={styles.headerCell}>
            {a.label}
          </Text>
        ))}
      </View>
      {Object.keys(FEATURE_ACTIONS).map((feature) => (
        <View key={feature} style={styles.row}>
          <Text style={styles.featureCell}>{FEATURE_LABELS[feature]}</Text>
          {ACTIONS.map((a) => {
            if (!FEATURE_ACTIONS[feature].includes(a.key)) {
              return <View key={a.key} style={styles.checkboxCell} />;
            }
            const checked = !!permissions[feature]?.[a.key];
            return (
              <Pressable
                key={a.key}
                style={styles.checkboxCell}
                onPress={() => toggle(feature, a.key)}
              >
                <View style={[styles.checkbox, checked && styles.checkboxChecked]}>
                  {checked && <Text style={styles.tick}>✓</Text>}
                </View>
              </Pressable>
            );
          })}
        </View>
      ))}

      <SalesRulesEditor permissions={permissions} onChange={onChange} />
    </View>
  );
}

// Per-member rules for changing prices and giving discounts at the till.
function SalesRulesEditor({ permissions, onChange }: Props) {
  const sales = permissions.sales ?? {};
  function set(key: string, value: boolean | number | null) {
    onChange({ ...permissions, sales: { ...sales, [key]: value } });
  }
  function setMax(key: string, text: string) {
    const n = parseFloat(text);
    set(key, text.trim() === "" || !Number.isFinite(n) ? null : Math.max(0, n));
  }
  const rows: { key: string; label: string; limits: { key: string; label: string }[] }[] = [
    { key: "receive_payments", label: "Can receive udhaar payments", limits: [] },
    { key: "view_costs", label: "Can see cost prices and profit", limits: [] },
    { key: "cancel_today_only", label: "Can cancel only today's orders (needs Orders → Del)", limits: [] },
    { key: "price", label: "Can change an item's price", limits: [] },
    { key: "discount_flat", label: "Can give a discount in rupees", limits: [{ key: "discount_flat_max", label: "Max Rs." }] },
    { key: "discount_percent", label: "Can give a percentage discount", limits: [{ key: "discount_percent_max", label: "Max %" }] },
    {
      key: "return_no_receipt",
      label: "Can take returns without a receipt",
      limits: [
        { key: "return_no_receipt_max", label: "Max Rs. per return" },
        { key: "return_no_receipt_percent", label: "Refund up to % of price" },
      ],
    },
  ];
  return (
    <View style={styles.salesBox}>
      <Text style={styles.salesTitle}>Sales, money and returns</Text>
      {rows.map((r) => {
        const checked = sales[r.key] === true;
        return (
          <View key={r.key} style={styles.salesRow}>
            <Pressable style={styles.salesToggle} onPress={() => set(r.key, !checked)}>
              <View style={[styles.checkbox, checked && styles.checkboxChecked]}>
                {checked && <Text style={styles.tick}>✓</Text>}
              </View>
              <Text style={styles.salesLabel}>{r.label}</Text>
            </Pressable>
            {checked &&
              r.limits.map((l) => {
                const max = sales[l.key];
                return (
                  <View key={l.key} style={styles.maxRow}>
                    <Text style={styles.maxLabel}>{l.label}</Text>
                    <TextInput
                      style={styles.maxInput}
                      keyboardType="decimal-pad"
                      placeholder="No limit"
                      value={typeof max === "number" ? String(max) : ""}
                      onChangeText={(v) => setMax(l.key, v)}
                    />
                  </View>
                );
              })}
          </View>
        );
      })}
      <Text style={styles.salesHint}>
        Leave a limit empty for no limit. The owner has no limits. A return without a receipt is one for items not
        found in any earlier sale.
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  row: {
    flexDirection: "row",
    alignItems: "center",
    paddingVertical: theme.spacing.sm,
    borderBottomWidth: 1,
    borderBottomColor: theme.colors.border,
  },
  featureCell: { flex: 1, color: theme.colors.text, fontWeight: "600" },
  headerCell: {
    width: 44,
    textAlign: "center",
    color: theme.colors.muted,
    fontSize: 11,
    fontWeight: "600",
  },
  checkboxCell: { width: 44, alignItems: "center" },
  checkbox: {
    width: 22,
    height: 22,
    borderRadius: 6,
    borderWidth: 1,
    borderColor: theme.colors.border,
    justifyContent: "center",
    alignItems: "center",
  },
  checkboxChecked: { backgroundColor: theme.colors.primary, borderColor: theme.colors.primary },
  tick: { color: "#fff", fontSize: 13, fontWeight: "700" },
  salesBox: { marginTop: theme.spacing.lg },
  salesTitle: { fontWeight: "600", color: theme.colors.text, marginBottom: theme.spacing.sm },
  salesRow: { paddingVertical: theme.spacing.sm, borderBottomWidth: 1, borderBottomColor: theme.colors.border },
  salesToggle: { flexDirection: "row", alignItems: "center", gap: 10 },
  salesLabel: { color: theme.colors.text, flex: 1 },
  maxRow: { flexDirection: "row", alignItems: "center", gap: 8, marginTop: 8, marginLeft: 32 },
  maxLabel: { color: theme.colors.muted, fontSize: 13 },
  maxInput: {
    borderWidth: 1,
    borderColor: theme.colors.border,
    borderRadius: theme.radius.sm,
    paddingHorizontal: 10,
    paddingVertical: 6,
    width: 110,
    backgroundColor: theme.colors.surface,
  },
  salesHint: { color: theme.colors.muted, fontSize: 12, marginTop: theme.spacing.sm },
});
