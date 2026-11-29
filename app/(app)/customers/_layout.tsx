import { Stack } from "expo-router";

// Opening a nested screen from another tab or a link still puts the list
// underneath it, so the header back button always leads to the list.
export const unstable_settings = { initialRouteName: "index" };

export default function CustomersLayout() {
  return (
    <Stack screenOptions={{ headerShown: true }}>
      <Stack.Screen name="index" options={{ title: "Customers" }} />
      <Stack.Screen name="new" options={{ title: "Add Customer" }} />
      <Stack.Screen name="[id]" options={{ title: "Customer" }} />
    </Stack>
  );
}
