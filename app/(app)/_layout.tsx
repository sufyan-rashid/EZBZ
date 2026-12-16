import { Ionicons } from "@expo/vector-icons";
import { Tabs, useRouter, useSegments } from "expo-router";
import { useEffect } from "react";
import { Pressable, StyleSheet, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { Text } from "../../src/components/translated";
import { useBusiness } from "../../src/hooks/useBusiness";
import { useSubscription } from "../../src/hooks/useSubscription";
import { can } from "../../src/lib/permissions";
import { theme } from "../../src/lib/theme";
import { useIsDesktop } from "../../src/hooks/useIsDesktop";
import { DesktopSidebar } from "../../src/components/desktop-sidebar";
import { useT } from "../../src/lib/i18n";

export default function AppLayout() {
  const { isActive, loading, hasModule } = useSubscription();
  const { permissions } = useBusiness();
  const isDesktop = useIsDesktop();
  const t = useT();
  const router = useRouter();
  const insets = useSafeAreaInsets();

  // Subscriptions are managed from the separate admin web panel (admin-web/),
  // so the platform admin follows the same rule as everyone else here.
  const segments = useSegments();
  const onDataScreen = (segments as string[]).includes("data");
  useEffect(() => {
    if (loading) return;
    // The Data screen stays open so an expired shop can still take its data out.
    if (!isActive && !onDataScreen) {
      router.replace("/subscription-expired");
    }
  }, [isActive, loading, onDataScreen]);

  // A tab shows only when the shop's plan has its module and the person
  // has access to it.
  const canViewDashboard = can(permissions, "dashboard", "view");
  const canViewOrders = can(permissions, "orders", "view") && (hasModule("sales") || hasModule("invoice"));
  const canViewCustomers = can(permissions, "customers", "view") && hasModule("khata");
  const canViewProducts =
    can(permissions, "products", "view") && (hasModule("sales") || hasModule("stock") || hasModule("purchases"));
  // The big button makes a product sale, or a typed bill when the shop only
  // has bills.
  const saleRoute = hasModule("sales") ? "/(app)/orders/new" : hasModule("invoice") ? "/(app)/orders/invoice" : null;

  const segs = segments as string[];
  // Phones get a big New sale button above the tabs, like other POS apps.
  // Only on the tab's own first screen: on a form or a record it would cover
  // fields and buttons near the bottom.
  const showSaleButton =
    !isDesktop &&
    saleRoute !== null &&
    can(permissions, "orders", "add") &&
    segs.length <= 2 &&
    segs[1] !== "more";

  return (
    <View style={{ flex: 1 }}>
    <Tabs
      tabBar={isDesktop ? (props) => <DesktopSidebar {...props} /> : undefined}
      screenOptions={{
        headerShown: false,
        // Leaving a tab resets it, so coming back to Orders/Customers/Products
        // shows the list instead of whichever record was open last.
        popToTopOnBlur: true,
        // Wide screens get a side menu instead of the phone-style bottom tabs.
        ...(isDesktop ? { tabBarPosition: "left" as const } : null),
        tabBarActiveTintColor: theme.colors.primary,
        tabBarInactiveTintColor: theme.colors.muted,
      }}
    >
      <Tabs.Screen
        name="dashboard"
        options={{
          title: t("Dashboard"),
          href: canViewDashboard ? undefined : null,
          tabBarIcon: ({ color, size }) => (
            <Ionicons name="grid-outline" size={size} color={color} />
          ),
        }}
      />
      <Tabs.Screen
        name="products"
        options={{
          title: t("Products"),
          href: canViewProducts ? undefined : null,
          tabBarIcon: ({ color, size }) => (
            <Ionicons name="pricetags-outline" size={size} color={color} />
          ),
        }}
      />
      <Tabs.Screen
        name="orders"
        options={{
          title: t("Orders"),
          href: canViewOrders ? undefined : null,
          tabBarIcon: ({ color, size }) => (
            <Ionicons name="receipt-outline" size={size} color={color} />
          ),
        }}
      />
      <Tabs.Screen
        name="customers"
        options={{
          title: t("Customers"),
          href: canViewCustomers ? undefined : null,
          tabBarIcon: ({ color, size }) => (
            <Ionicons name="people-outline" size={size} color={color} />
          ),
        }}
      />
      <Tabs.Screen
        name="more"
        options={{
          title: t("More"),
          tabBarIcon: ({ color, size }) => (
            <Ionicons name="menu-outline" size={size} color={color} />
          ),
        }}
      />
    </Tabs>
      {showSaleButton && (
        <Pressable
          onPress={() => saleRoute && router.push(saleRoute, { withAnchor: true })}
          style={({ pressed }) => [styles.fab, { bottom: 64 + insets.bottom }, pressed && { transform: [{ scale: 0.96 }] }]}
          accessibilityRole="button"
          accessibilityLabel={t(hasModule("sales") ? "New sale" : "New bill")}
        >
          <Ionicons name="add" size={22} color="#fff" />
          <Text style={styles.fabText}>{hasModule("sales") ? "New sale" : "New bill"}</Text>
        </Pressable>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  fab: {
    position: "absolute",
    right: 16,
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    height: 48,
    paddingHorizontal: 18,
    borderRadius: 24,
    backgroundColor: theme.colors.primary,
    shadowColor: "#000",
    shadowOpacity: 0.18,
    shadowRadius: 8,
    shadowOffset: { width: 0, height: 3 },
    elevation: 4,
  },
  fabText: { color: "#fff", fontWeight: "600", fontSize: 15 },
});
