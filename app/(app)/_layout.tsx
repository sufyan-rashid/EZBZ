import { Ionicons } from "@expo/vector-icons";
import { Tabs, useRouter } from "expo-router";
import { useEffect } from "react";
import { useBusiness } from "../../src/hooks/useBusiness";
import { useSubscription } from "../../src/hooks/useSubscription";
import { can } from "../../src/lib/permissions";
import { theme } from "../../src/lib/theme";
import { useIsDesktop } from "../../src/hooks/useIsDesktop";
import { DesktopSidebar } from "../../src/components/desktop-sidebar";
import { useT } from "../../src/lib/i18n";

export default function AppLayout() {
  const { isActive, loading } = useSubscription();
  const { permissions } = useBusiness();
  const isDesktop = useIsDesktop();
  const t = useT();
  const router = useRouter();

  // Subscriptions are managed from the separate admin web panel (admin-web/),
  // so the platform admin follows the same rule as everyone else here.
  useEffect(() => {
    if (loading) return;
    if (!isActive) {
      router.replace("/subscription-expired");
    }
  }, [isActive, loading]);

  const canViewDashboard = can(permissions, "dashboard", "view");
  const canViewOrders = can(permissions, "orders", "view");
  const canViewCustomers = can(permissions, "customers", "view");
  const canViewProducts = can(permissions, "products", "view");

  return (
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
  );
}
