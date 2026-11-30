import type { ReactNode } from "react";
import { Pressable, StyleSheet, View, type TextStyle, type ViewStyle } from "react-native";
import { Text } from "./translated";
import { theme } from "../lib/theme";

// Shared look for the Products, Orders and Customers lists: one quiet card
// of rows split by hairlines. On desktop the rows line up under a header,
// like a table; on phones each row stacks its details.

type PressState = { pressed: boolean; hovered?: boolean };

export type Column = { label: string; flex: number; align?: "left" | "right" };

export function ListHeader({ columns }: { columns: Column[] }) {
  return (
    <View style={styles.header}>
      {columns.map((c) => (
        <Text key={c.label} style={[styles.headerText, { flex: c.flex }, c.align === "right" && styles.right]} numberOfLines={1}>
          {c.label}
        </Text>
      ))}
    </View>
  );
}

export function ListRow({ onPress, children, style }: { onPress?: () => void; children: ReactNode; style?: ViewStyle }) {
  return (
    <Pressable
      onPress={onPress}
      disabled={!onPress}
      style={(s) => [styles.row, (s as PressState).hovered && styles.rowHover, s.pressed && styles.rowPressed, style]}
    >
      {children}
    </Pressable>
  );
}

// A cell on the desktop table row.
export function Cell({
  flex,
  align,
  children,
  style,
}: {
  flex: number;
  align?: "left" | "right";
  children: ReactNode;
  style?: TextStyle;
}) {
  return (
    <Text style={[styles.cell, { flex }, align === "right" && styles.right, style]} numberOfLines={1}>
      {children}
    </Text>
  );
}

const TONES = {
  success: { bg: "#DCFCE7", fg: "#15803D" },
  warning: { bg: "#FEF3C7", fg: "#B45309" },
  error: { bg: "#FEE2E2", fg: "#B91C1C" },
  muted: { bg: theme.colors.raised, fg: theme.colors.muted },
} as const;

export function StatusPill({ tone, label }: { tone: keyof typeof TONES; label: string }) {
  return (
    <View style={[styles.pill, { backgroundColor: TONES[tone].bg }]}>
      <Text style={[styles.pillText, { color: TONES[tone].fg }]}>{label}</Text>
    </View>
  );
}

export const listStyles = StyleSheet.create({
  // The card that holds the rows.
  card: {
    backgroundColor: theme.colors.surface,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: theme.colors.border,
    overflow: "hidden",
  },
  primary: { fontSize: 15, fontWeight: "500", color: theme.colors.text },
  secondary: { fontSize: 13, color: theme.colors.muted, marginTop: 2 },
  amount: { fontSize: 15, fontWeight: "500", color: theme.colors.text, fontVariant: ["tabular-nums"] },
  emptyBox: { alignItems: "center", paddingVertical: 48, paddingHorizontal: 16 },
  emptyText: { color: theme.colors.muted, marginBottom: 16, textAlign: "center" },
});

const styles = StyleSheet.create({
  header: {
    flexDirection: "row",
    gap: 16,
    paddingHorizontal: 16,
    paddingVertical: 10,
    backgroundColor: theme.colors.background,
    borderBottomWidth: 1,
    borderBottomColor: theme.colors.border,
  },
  headerText: { fontSize: 12, color: theme.colors.muted, fontWeight: "500" },
  right: { textAlign: "right" },
  row: {
    flexDirection: "row",
    alignItems: "center",
    gap: 16,
    minHeight: 56,
    paddingHorizontal: 16,
    paddingVertical: 10,
    borderBottomWidth: 1,
    borderBottomColor: theme.colors.raised,
    backgroundColor: theme.colors.surface,
  },
  rowHover: { backgroundColor: theme.colors.background },
  rowPressed: { backgroundColor: theme.colors.raised },
  cell: { fontSize: 14, color: theme.colors.text },
  pill: { borderRadius: 6, paddingHorizontal: 8, paddingVertical: 2, alignSelf: "flex-end" },
  pillText: { fontSize: 12, fontWeight: "500" },
});
