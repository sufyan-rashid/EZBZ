import { View, Pressable, ScrollView, StyleSheet } from "react-native";
import { Text } from "../../../src/components/translated";
import { useRouter } from "expo-router";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useBusiness } from "../../../src/hooks/useBusiness";
import { useOfflineSync } from "../../../src/hooks/useOfflineSync";
import { useSubscription } from "../../../src/hooks/useSubscription";
import { supabase } from "../../../src/lib/supabase";
import { showAlert } from "../../../src/lib/alert";
import { can } from "../../../src/lib/permissions";
import { theme } from "../../../src/lib/theme";
import { LanguagePicker } from "../../../src/components/language-picker";

export default function More() {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const { business, permissions, memberships, role } = useBusiness();
  const { hasModule } = useSubscription();
  const { pendingOrderCount, pendingReturnCount, pendingCustomerCount, pendingPaymentCount } = useOfflineSync();
  const pendingTotal = pendingOrderCount + pendingReturnCount + pendingCustomerCount + pendingPaymentCount;

  function handleLogout() {
    showAlert("Log out?", "", [
      { text: "Cancel", style: "cancel" },
      { text: "Log Out", style: "destructive", onPress: () => supabase.auth.signOut() },
    ]);
  }

  const groups = [
    {
      title: "Daily work",
      items: [
        { name: "New bill (typed by hand)", route: "/(app)/orders/invoice", show: hasModule("invoice") && can(permissions, "orders", "add") },
        { name: "Purchases & Suppliers", route: "/(app)/more/purchases", show: hasModule("purchases") && can(permissions, "purchases", "view") },
        {
          name: "Expiry dates",
          route: "/(app)/more/expiry",
          show: hasModule("expiry") && !!business?.track_expiry && can(permissions, "products", "view"),
        },
        { name: "Expenses", route: "/(app)/more/expenses", show: hasModule("expenses") && can(permissions, "expenses", "view") },
        { name: "Returns", route: "/(app)/more/returns", show: hasModule("sales") && can(permissions, "returns", "view") },
        // Only when something is waiting, so it isn't one more thing to read.
        { name: `Pending Sync (${pendingTotal})`, route: "/(app)/more/pending-sync", show: pendingTotal > 0 },
      ],
    },
    {
      title: "Accounts",
      items: [{ name: "Reports", route: "/(app)/more/reports", show: hasModule("reports") && can(permissions, "reports", "view") }],
    },
    {
      title: "Shop",
      items: [
        { name: "Team", route: "/(app)/more/team", show: can(permissions, "team", "view") },
        { name: "Business Settings", route: "/(app)/more/settings", show: can(permissions, "settings", "view") },
        { name: "Data", route: "/(app)/more/data", show: can(permissions, "data", "view") },
      ],
    },
    {
      title: "Account",
      items: [
        { name: "My Account", route: "/(app)/more/account", show: true },
        { name: "My plan", route: "/(app)/more/plan", show: role === "Owner" },
        {
          name: memberships.length > 1 ? "Switch Business" : "My Businesses",
          route: "/(onboarding)/select-business",
          show: true,
        },
      ],
    },
  ]
    .map((group) => ({ ...group, items: group.items.filter((item) => item.show) }))
    .filter((group) => group.items.length > 0);

  return (
    <ScrollView
      style={styles.container}
      contentContainerStyle={{
        padding: theme.spacing.lg,
        paddingTop: insets.top + theme.spacing.lg,
        paddingBottom: theme.spacing.xl,
      }}
    >
      <Text style={styles.title}>More</Text>
      {groups.length === 0 ? (
        <Text style={styles.empty}>Ask your business owner for access to more sections.</Text>
      ) : (
        groups.map((group) => (
          <View key={group.title} style={styles.group}>
            <Text style={styles.groupTitle}>{group.title}</Text>
            <View style={styles.groupCard}>
              {group.items.map((item) => (
                <Pressable key={item.name} style={styles.row} onPress={() => router.push(item.route as any)}>
                  <Text style={styles.rowText}>{item.name}</Text>
                  <Text style={styles.chevron}>›</Text>
                </Pressable>
              ))}
            </View>
          </View>
        ))
      )}

      <View style={styles.group}>
        <Text style={styles.groupTitle}>Language</Text>
        <LanguagePicker />
      </View>

      <Pressable style={styles.logoutButton} onPress={handleLogout}>
        <Text style={styles.logoutText}>Log Out</Text>
      </Pressable>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: theme.colors.background },
  title: { fontSize: 22, fontWeight: "700", color: theme.colors.text, marginBottom: theme.spacing.lg },
  group: { marginBottom: theme.spacing.lg },
  groupTitle: {
    fontSize: 12,
    fontWeight: "700",
    color: theme.colors.muted,
    textTransform: "uppercase",
    letterSpacing: 0.5,
    marginBottom: theme.spacing.xs,
  },
  groupCard: {
    backgroundColor: theme.colors.surface,
    borderRadius: theme.radius.md,
    borderWidth: 1,
    borderColor: theme.colors.border,
    overflow: "hidden",
  },
  row: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    minHeight: 52,
    paddingHorizontal: theme.spacing.md,
    paddingVertical: theme.spacing.md,
    borderBottomWidth: 1,
    borderBottomColor: theme.colors.border,
  },
  rowText: { color: theme.colors.text, fontSize: 16 },
  chevron: { color: theme.colors.muted, fontSize: 20 },
  empty: { color: theme.colors.muted },
  logoutButton: {
    padding: theme.spacing.md,
    minHeight: 48,
    justifyContent: "center",
    alignItems: "center",
    marginTop: theme.spacing.sm,
  },
  logoutText: { color: theme.colors.error, fontWeight: "600" },
});
