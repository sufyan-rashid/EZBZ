import { Stack } from "expo-router";
import { useIsDesktop } from "../../../src/hooks/useIsDesktop";
import { desktopContentStyle } from "../../../src/lib/desktopLayout";

// Opening a nested screen from another tab or a link still puts the list
// underneath it, so the header back button always leads to the list.
export const unstable_settings = { initialRouteName: "index" };

export default function CustomersLayout() {
  const isDesktop = useIsDesktop();
  return (
    <Stack screenOptions={{ headerShown: true, contentStyle: isDesktop ? desktopContentStyle : undefined }}>
      <Stack.Screen name="index" options={{ title: "Customers" }} />
      <Stack.Screen name="new" options={{ title: "Add Customer" }} />
      <Stack.Screen name="[id]" options={{ title: "Customer" }} />
    </Stack>
  );
}
