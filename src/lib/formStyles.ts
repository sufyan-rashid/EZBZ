import { StyleSheet } from "react-native";
import { theme } from "./theme";

// Shared look for simple form and list screens.
export const formStyles = StyleSheet.create({
  container: { padding: theme.spacing.lg, backgroundColor: theme.colors.background, gap: 0 },
  screen: { flex: 1, backgroundColor: theme.colors.background },
  centered: {
    flex: 1,
    justifyContent: "center",
    alignItems: "center",
    padding: theme.spacing.lg,
    backgroundColor: theme.colors.background,
  },
  input: {
    borderWidth: 1,
    borderColor: theme.colors.border,
    borderRadius: theme.radius.md,
    padding: theme.spacing.md,
    marginBottom: theme.spacing.md,
    backgroundColor: theme.colors.surface,
  },
  label: { color: theme.colors.muted, marginBottom: theme.spacing.xs, fontSize: 13 },
  sectionTitle: { fontSize: 15, fontWeight: "600", color: theme.colors.text, marginTop: theme.spacing.lg, marginBottom: theme.spacing.sm },
  muted: { color: theme.colors.muted },
  hint: { color: theme.colors.muted, fontSize: 13, marginBottom: theme.spacing.md },
  pickerWrapper: {
    borderWidth: 1,
    borderColor: theme.colors.border,
    borderRadius: theme.radius.md,
    marginBottom: theme.spacing.md,
    backgroundColor: theme.colors.surface,
  },
  card: {
    backgroundColor: theme.colors.surface,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: theme.colors.border,
    padding: theme.spacing.md,
    marginBottom: theme.spacing.md,
  },
  rowBetween: { flexDirection: "row", justifyContent: "space-between", alignItems: "center", gap: 12 },
  big: { fontSize: 22, fontWeight: "600", color: theme.colors.text, fontVariant: ["tabular-nums"] },
});
