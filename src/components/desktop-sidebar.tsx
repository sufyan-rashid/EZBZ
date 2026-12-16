import { Ionicons } from "@expo/vector-icons";
import { Tabs, useRouter } from "expo-router";
import type { ComponentProps } from "react";
import { Pressable, StyleSheet, View } from "react-native";
import { BrandLogo } from "./brand-logo";
import { Text } from "./translated";
import { useBusiness } from "../hooks/useBusiness";
import { useSubscription } from "../hooks/useSubscription";
import { useNetwork } from "../hooks/useNetwork";
import { useOfflineSync } from "../hooks/useOfflineSync";
import { can } from "../lib/permissions";
import { theme } from "../lib/theme";

type TabBarProps = Parameters<NonNullable<ComponentProps<typeof Tabs>["tabBar"]>>[0];

// Web's Pressable reports hover too; React Native's types only know `pressed`.
type PressState = { pressed: boolean; hovered?: boolean };

// The side menu for wide screens: the shop's name, the one action a till
// needs most, the sections, and whether everything has reached the server.
export function DesktopSidebar({ state, descriptors, navigation }: TabBarProps) {
  const router = useRouter();
  const { business, permissions } = useBusiness();
  const { hasModule } = useSubscription();
  // A product sale, or a typed bill when the shop only has bills.
  const saleRoute = hasModule("sales") ? "/(app)/orders/new" : hasModule("invoice") ? "/(app)/orders/invoice" : null;
  const { isConnected } = useNetwork();
  const { pendingOrderCount, pendingReturnCount, pendingCustomerCount, pendingPaymentCount, syncing } =
    useOfflineSync();
  const pending = pendingOrderCount + pendingReturnCount + pendingCustomerCount + pendingPaymentCount;

  const syncLabel = !isConnected
    ? pending > 0
      ? `Offline · ${pending} waiting to sync`
      : "Offline · saving on this device"
    : syncing
      ? "Syncing..."
      : pending > 0
        ? `${pending} waiting to sync`
        : "Online · all synced";
  const syncColor = !isConnected ? theme.colors.warning : pending > 0 ? theme.colors.secondary : theme.colors.success;

  return (
    <View style={styles.sidebar}>
      <View style={styles.brand}>
        <BrandLogo size={30} withName />
        <Text style={styles.businessName} numberOfLines={1}>
          {business?.name ?? ""}
        </Text>
      </View>

      {saleRoute && can(permissions, "orders", "add") && (
        <Pressable
          style={(s) => [styles.newSale, (s as PressState).hovered && styles.newSaleHover, s.pressed && styles.pressed]}
          onPress={() => router.push(saleRoute, { withAnchor: true })}
          accessibilityRole="button"
        >
          <Ionicons name="add" size={18} color="#fff" />
          <Text style={styles.newSaleText}>{hasModule("sales") ? "New sale" : "New bill"}</Text>
        </Pressable>
      )}

      <View style={styles.nav}>
        {state.routes.map((route, index) => {
          const { options } = descriptors[route.key];
          // expo-router hides tabs the user may not open with display: none.
          if (StyleSheet.flatten(options.tabBarItemStyle)?.display === "none") return null;
          const focused = state.index === index;
          const label = typeof options.title === "string" ? options.title : route.name;

          const onPress = () => {
            const event = navigation.emit({ type: "tabPress", target: route.key, canPreventDefault: true });
            if (!focused && !event.defaultPrevented) navigation.navigate(route.name, route.params);
          };

          return (
            <Pressable
              key={route.key}
              onPress={onPress}
              accessibilityRole="link"
              accessibilityState={{ selected: focused }}
              style={(s) => [
                styles.navItem,
                (s as PressState).hovered && !focused && styles.navItemHover,
                focused && styles.navItemActive,
              ]}
            >
              {options.tabBarIcon?.({
                focused,
                size: 18,
                color: focused ? theme.colors.primary : theme.colors.muted,
              })}
              <Text style={[styles.navLabel, focused && styles.navLabelActive]}>{label}</Text>
            </Pressable>
          );
        })}
      </View>

      <Pressable
        style={styles.status}
        disabled={pending === 0}
        onPress={() => router.push("/(app)/more/pending-sync", { withAnchor: true })}
      >
        <View style={[styles.statusDot, { backgroundColor: syncColor }]} />
        <Text style={styles.statusText} numberOfLines={1}>
          {syncLabel}
        </Text>
      </Pressable>
    </View>
  );
}

const styles = StyleSheet.create({
  sidebar: {
    width: 248,
    paddingHorizontal: 12,
    paddingTop: 24,
    paddingBottom: 16,
    backgroundColor: theme.colors.surface,
    borderRightWidth: 1,
    borderRightColor: theme.colors.border,
  },
  brand: { paddingHorizontal: 12, marginBottom: 20 },
  businessName: { fontSize: 13, color: theme.colors.muted, marginTop: 4 },
  newSale: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 8,
    height: 40,
    borderRadius: 8,
    backgroundColor: theme.colors.primary,
    marginBottom: 24,
  },
  newSaleHover: { backgroundColor: "#1D4ED8" },
  pressed: { transform: [{ scale: 0.98 }] },
  newSaleText: { color: "#fff", fontSize: 14, fontWeight: "500" },
  nav: { gap: 2 },
  navItem: {
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
    height: 36,
    paddingHorizontal: 12,
    borderRadius: 8,
  },
  navItemHover: { backgroundColor: theme.colors.background },
  navItemActive: { backgroundColor: theme.colors.raised },
  navLabel: { fontSize: 14, color: theme.colors.textSecondary },
  navLabelActive: { color: theme.colors.text, fontWeight: "500" },
  status: {
    marginTop: "auto",
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    paddingHorizontal: 12,
    paddingVertical: 8,
  },
  statusDot: { width: 8, height: 8, borderRadius: 4 },
  statusText: { fontSize: 12, color: theme.colors.muted, flexShrink: 1 },
});
