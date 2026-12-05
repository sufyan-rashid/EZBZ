import { Stack } from "expo-router";
import { useIsDesktop } from "../../../src/hooks/useIsDesktop";
import { desktopContentStyle } from "../../../src/lib/desktopLayout";
import { useT } from "../../../src/lib/i18n";

// Opening a nested screen from another tab or a link still puts the list
// underneath it, so the header back button always leads to the list.
export const unstable_settings = { initialRouteName: "index" };

export default function ProductsLayout() {
  const t = useT();
  const isDesktop = useIsDesktop();
  return (
    <Stack screenOptions={{ headerShown: true, contentStyle: isDesktop ? desktopContentStyle : undefined }}>
      <Stack.Screen name="index" options={{ title: t("Products") }} />
      <Stack.Screen name="new" options={{ title: t("Add Product") }} />
      <Stack.Screen name="[id]" options={{ title: t("Edit Product") }} />
      <Stack.Screen name="categories" options={{ title: t("Categories") }} />
      <Stack.Screen name="import" options={{ title: t("Import Products") }} />
      <Stack.Screen name="bulk-price" options={{ title: t("Change prices") }} />
    </Stack>
  );
}
