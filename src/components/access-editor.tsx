import { useState } from "react";
import { View, Pressable, Switch, StyleSheet } from "react-native";
import { Text, TextInput } from "./translated";
import {
  ACCESS_GROUPS,
  AccessItem,
  GranularPermissions,
  isAccessOn,
  ROLE_PRESETS,
  setAccess,
} from "../lib/permissions";
import { theme } from "../lib/theme";
import { featureAllowed } from "../lib/modules";
import { useSubscription } from "../hooks/useSubscription";

type Props = {
  permissions: GranularPermissions;
  onChange: (permissions: GranularPermissions) => void;
};

// What a team member can do, as plain switches grouped by area.
export function AccessEditor({ permissions, onChange }: Props) {
  const [open, setOpen] = useState<string | null>(null);
  const { hasModule } = useSubscription();
  // Access to a part of the app outside the shop's plan isn't offered.
  const groups = ACCESS_GROUPS.map((group) => ({
    ...group,
    items: group.items.filter((i) => i.grants.every(([feature]) => featureAllowed(feature, hasModule))),
  })).filter((group) => group.items.length > 0);

  return (
    <View>
      {groups.map((group) => {
        const onCount = group.items.filter((i) => isAccessOn(permissions, i)).length;
        const isOpen = open === group.title;
        return (
          <View key={group.title} style={styles.group}>
            <Pressable style={styles.groupHeader} onPress={() => setOpen(isOpen ? null : group.title)}>
              <Text style={styles.groupTitle}>{group.title}</Text>
              <Text style={[styles.groupCount, onCount > 0 && { color: theme.colors.primary }]}>
                {onCount === 0 ? "Off" : `${onCount} of ${group.items.length} on`}
              </Text>
              <Text style={styles.chevron}>{isOpen ? "▾" : "▸"}</Text>
            </Pressable>
            {isOpen &&
              group.items.map((item) => (
                <AccessRow key={item.key} item={item} permissions={permissions} onChange={onChange} />
              ))}
          </View>
        );
      })}
    </View>
  );
}

const ALL_ITEMS = ACCESS_GROUPS.flatMap((g) => g.items);

// Which ready-made role the current switches match, if any.
export function matchingPreset(permissions: GranularPermissions): string {
  const p = ROLE_PRESETS.find((preset) =>
    ALL_ITEMS.every((i) => isAccessOn(preset.permissions, i) === isAccessOn(permissions, i)),
  );
  return p?.label ?? "Custom";
}

export function RolePicker({ selected, onPick }: { selected: string; onPick: (label: string) => void }) {
  const options = [...ROLE_PRESETS, { label: "Custom", description: "Choose each thing yourself below." }];
  return (
    <View style={{ gap: theme.spacing.sm, marginBottom: theme.spacing.md }}>
      {options.map((o) => {
        const on = selected === o.label;
        return (
          <Pressable key={o.label} style={[styles.roleCard, on && styles.roleCardOn]} onPress={() => onPick(o.label)}>
            <View style={[styles.radio, on && styles.radioOn]}>{on && <View style={styles.radioDot} />}</View>
            <View style={{ flex: 1 }}>
              <Text style={styles.roleTitle}>{o.label}</Text>
              <Text style={styles.hint}>{o.description}</Text>
            </View>
          </Pressable>
        );
      })}
    </View>
  );
}

function AccessRow({ item, permissions, onChange }: Props & { item: AccessItem }) {
  const on = isAccessOn(permissions, item);
  const sales = permissions.sales ?? {};
  function setRule(key: string, value: boolean | number | null) {
    onChange({ ...permissions, sales: { ...sales, [key]: value } });
  }

  return (
    <View style={styles.row}>
      <View style={styles.rowMain}>
        <Pressable style={{ flex: 1 }} onPress={() => onChange(setAccess(permissions, item, !on))}>
          <Text style={styles.label}>{item.label}</Text>
          {item.hint ? <Text style={styles.hint}>{item.hint}</Text> : null}
        </Pressable>
        <Switch
          value={on}
          onValueChange={(v) => onChange(setAccess(permissions, item, v))}
          trackColor={{ true: theme.colors.primary, false: theme.colors.border }}
        />
      </View>
      {on &&
        item.limits?.map((l) =>
          l.kind === "check" ? (
            <Pressable key={l.key} style={styles.limitRow} onPress={() => setRule(l.key, sales[l.key] !== true)}>
              <View style={[styles.checkbox, sales[l.key] === true && styles.checkboxOn]}>
                {sales[l.key] === true && <Text style={styles.tick}>✓</Text>}
              </View>
              <Text style={styles.limitLabel}>{l.label}</Text>
            </Pressable>
          ) : (
            <View key={l.key} style={styles.limitRow}>
              <Text style={[styles.limitLabel, { flex: 1 }]}>{l.label}</Text>
              <TextInput
                style={styles.limitInput}
                keyboardType="decimal-pad"
                placeholder="No limit"
                value={typeof sales[l.key] === "number" ? String(sales[l.key]) : ""}
                onChangeText={(text) => {
                  const n = parseFloat(text);
                  setRule(l.key, text.trim() === "" || !Number.isFinite(n) ? null : Math.max(0, n));
                }}
              />
            </View>
          ),
        )}
    </View>
  );
}

const styles = StyleSheet.create({
  group: {
    backgroundColor: theme.colors.surface,
    borderWidth: 1,
    borderColor: theme.colors.border,
    borderRadius: theme.radius.md,
    marginBottom: theme.spacing.sm,
    overflow: "hidden",
  },
  groupHeader: { flexDirection: "row", alignItems: "center", padding: theme.spacing.md, gap: 8 },
  groupTitle: { flex: 1, fontSize: 15, fontWeight: "700", color: theme.colors.text },
  groupCount: { color: theme.colors.muted, fontSize: 13, fontWeight: "600" },
  chevron: { color: theme.colors.muted, fontSize: 14, width: 14, textAlign: "center" },
  row: { borderTopWidth: 1, borderTopColor: theme.colors.border, paddingHorizontal: theme.spacing.md, paddingVertical: 10 },
  rowMain: { flexDirection: "row", alignItems: "center", gap: 12 },
  label: { color: theme.colors.text, fontSize: 14, fontWeight: "500" },
  hint: { color: theme.colors.muted, fontSize: 12, marginTop: 2 },
  limitRow: { flexDirection: "row", alignItems: "center", gap: 10, marginTop: 8, paddingLeft: theme.spacing.md },
  limitLabel: { color: theme.colors.muted, fontSize: 13 },
  limitInput: {
    borderWidth: 1,
    borderColor: theme.colors.border,
    borderRadius: theme.radius.sm,
    paddingHorizontal: 10,
    paddingVertical: 6,
    width: 100,
    backgroundColor: theme.colors.background,
  },
  checkbox: {
    width: 22,
    height: 22,
    borderRadius: 6,
    borderWidth: 1,
    borderColor: theme.colors.border,
    justifyContent: "center",
    alignItems: "center",
  },
  checkboxOn: { backgroundColor: theme.colors.primary, borderColor: theme.colors.primary },
  tick: { color: "#fff", fontSize: 13, fontWeight: "700" },
  roleCard: {
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
    padding: theme.spacing.md,
    borderWidth: 1,
    borderColor: theme.colors.border,
    borderRadius: theme.radius.md,
    backgroundColor: theme.colors.surface,
  },
  roleCardOn: { borderColor: theme.colors.primary, borderWidth: 2 },
  roleTitle: { fontSize: 15, fontWeight: "700", color: theme.colors.text },
  radio: {
    width: 20,
    height: 20,
    borderRadius: 10,
    borderWidth: 2,
    borderColor: theme.colors.border,
    alignItems: "center",
    justifyContent: "center",
  },
  radioOn: { borderColor: theme.colors.primary },
  radioDot: { width: 10, height: 10, borderRadius: 5, backgroundColor: theme.colors.primary },
});
