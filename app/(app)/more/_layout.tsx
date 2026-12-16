import { Stack } from "expo-router";
import { useIsDesktop } from "../../../src/hooks/useIsDesktop";
import { desktopContentStyle } from "../../../src/lib/desktopLayout";
import { useT } from "../../../src/lib/i18n";

// Opening a nested screen from another tab or a link still puts the list
// underneath it, so the header back button always leads to the list.
export const unstable_settings = { initialRouteName: "index" };

export default function MoreLayout() {
  const t = useT();
  const isDesktop = useIsDesktop();
  return (
    <Stack screenOptions={{ headerShown: true, contentStyle: isDesktop ? desktopContentStyle : undefined }}>
      <Stack.Screen name="index" options={{ title: t("More"), headerShown: false }} />
      <Stack.Screen name="inventory/index" options={{ title: t("Inventory") }} />
      <Stack.Screen name="inventory/[productId]" options={{ title: t("Count stock") }} />
      <Stack.Screen name="expiry" options={{ title: t("Expiry dates") }} />
      <Stack.Screen name="expenses/index" options={{ title: t("Expenses") }} />
      <Stack.Screen name="expenses/new" options={{ title: t("Add Expense") }} />
      <Stack.Screen name="expenses/[id]" options={{ title: t("Edit Expense") }} />
      <Stack.Screen name="reports/index" options={{ title: t("Reports") }} />
      <Stack.Screen name="returns/index" options={{ title: t("Returns") }} />
      <Stack.Screen name="returns/new" options={{ title: t("New Return") }} />
      <Stack.Screen name="returns/[id]" options={{ title: t("Return") }} />
      <Stack.Screen name="settings/index" options={{ title: t("Settings") }} />
      <Stack.Screen name="team/index" options={{ title: t("Team") }} />
      <Stack.Screen name="team/invite" options={{ title: t("Invite Team Member") }} />
      <Stack.Screen name="team/[id]" options={{ title: t("Edit Permissions") }} />
      <Stack.Screen name="pending-sync" options={{ title: t("Pending Sync") }} />
      <Stack.Screen name="purchases/index" options={{ title: t("Purchases & Suppliers") }} />
      <Stack.Screen name="purchases/new" options={{ title: t("New Purchase") }} />
      <Stack.Screen name="purchases/supplier-new" options={{ title: t("Add Supplier") }} />
      <Stack.Screen name="purchases/supplier/[id]" options={{ title: t("Supplier") }} />
      <Stack.Screen name="purchases/[id]" options={{ title: t("Purchase") }} />
      <Stack.Screen name="purchases/supplier-return" options={{ title: t("Return stock to supplier") }} />
      <Stack.Screen name="team/activity" options={{ title: t("Activity") }} />
      <Stack.Screen name="plan" options={{ title: t("My plan") }} />
      <Stack.Screen name="account" options={{ title: t("My Account") }} />
      <Stack.Screen name="data" options={{ title: t("Data") }} />
    </Stack>
  );
}
