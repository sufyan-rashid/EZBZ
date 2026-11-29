import { Stack } from "expo-router";

// Opening a nested screen from another tab or a link still puts the list
// underneath it, so the header back button always leads to the list.
export const unstable_settings = { initialRouteName: "index" };

export default function ProductsLayout() {
  return (
    <Stack screenOptions={{ headerShown: true }}>
      <Stack.Screen name="index" options={{ title: "Products" }} />
      <Stack.Screen name="new" options={{ title: "Add Product" }} />
      <Stack.Screen name="[id]" options={{ title: "Edit Product" }} />
      <Stack.Screen name="categories" options={{ title: "Categories" }} />
      <Stack.Screen name="import" options={{ title: "Import Products" }} />
    </Stack>
  );
}
