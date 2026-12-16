import { useCallback, useState } from "react";
import { View, FlatList, Pressable, StyleSheet } from "react-native";
import { Text } from "../../../src/components/translated";
import { useFocusEffect, useRouter } from "expo-router";
import { supabase } from "../../../src/lib/supabase";
import { fetchAll } from "../../../src/lib/fetchAll";
import { useBusiness } from "../../../src/hooks/useBusiness";
import { useSubscription } from "../../../src/hooks/useSubscription";
import { SearchInput } from "../../../src/components/search-input";
import { SegmentedControl } from "../../../src/components/segmented-control";
import { Button } from "../../../src/components/button";
import { can } from "../../../src/lib/permissions";
import { formatQuantity, UnitType } from "../../../src/lib/units";
import { formatCurrency } from "../../../src/lib/currency";
import { theme } from "../../../src/lib/theme";
import { useIsDesktop } from "../../../src/hooks/useIsDesktop";
import { Cell, ListHeader, ListRow, StatusPill, listStyles, type Column } from "../../../src/components/list-table";

type Product = {
  id: string;
  name: string;
  sku: string | null;
  selling_price: number;
  stock_quantity: number;
  low_stock_threshold: number;
  unit_type: UnitType;
  unit: string | null;
  pack_size: number | null;
  pack_price: number | null;
};

function stockStatus(p: Product) {
  if (p.stock_quantity <= 0) return { label: "Out of stock", tone: "error" as const };
  if (p.stock_quantity <= p.low_stock_threshold) return { label: "Low stock", tone: "warning" as const };
  return { label: "In stock", tone: "success" as const };
}

const COLUMNS: Column[] = [
  { label: "Product", flex: 3 },
  { label: "Price", flex: 1.2, align: "right" },
  { label: "Stock", flex: 1.4, align: "right" },
  { label: "Status", flex: 1.2, align: "right" },
];

export default function ProductsList() {
  const { business, permissions } = useBusiness();
  // Without the stock module, stock isn't kept up to date, so it isn't shown.
  const stockOn = useSubscription().hasModule("stock");
  const canView = can(permissions, "products", "view");
  const canAdd = can(permissions, "products", "add");
  const canEdit = can(permissions, "products", "edit");
  const router = useRouter();
  const isDesktop = useIsDesktop();
  const [categories, setCategories] = useState<{ id: string; name: string }[]>([]);
  const [categoryFilter, setCategoryFilter] = useState<string>("");
  const [showTools, setShowTools] = useState(false);
  const [stockFilter, setStockFilter] = useState<"all" | "low" | "out">("all");
  const [products, setProducts] = useState<Product[]>([]);
  const [loaded, setLoaded] = useState(false);
  const [search, setSearch] = useState("");

  const loadProducts = useCallback(async () => {
    if (!business) return;
    const term = search.trim();
    const { data, error } = await fetchAll<Product>(() => {
      let query = supabase
        .from("products")
        .select("id, name, sku, category_id, selling_price, stock_quantity, low_stock_threshold, unit_type, unit, pack_size, pack_price")
        .eq("business_id", business.id)
        .eq("is_active", true)
        .order("name");
      if (term) query = query.ilike("name", `%${term}%`);
      return query;
    });
    if (error) console.log("Error fetching products:", error.message);
    setProducts(data ?? []);
    setLoaded(true);
    const { data: cats } = await supabase.from("product_categories").select("id, name").eq("business_id", business.id).order("name");
    setCategories(cats ?? []);
  }, [business?.id, search]);
  const shownProducts = products.filter((p: any) => {
    if (categoryFilter && p.category_id !== categoryFilter) return false;
    if (stockFilter === "out") return p.stock_quantity <= 0;
    if (stockFilter === "low") return p.stock_quantity > 0 && p.stock_quantity <= p.low_stock_threshold;
    return true;
  });
  const lowCount = products.filter((p) => p.stock_quantity > 0 && p.stock_quantity <= p.low_stock_threshold).length;
  const outCount = products.filter((p) => p.stock_quantity <= 0).length;

  useFocusEffect(
    useCallback(() => {
      loadProducts();
    }, [loadProducts]),
  );

  if (!canView) {
    return (
      <View style={styles.centered}>
        <Text style={{ color: theme.colors.muted }}>
          You don&apos;t have permission to view products.
        </Text>
      </View>
    );
  }

  return (
    <View style={styles.container}>
      <View style={styles.headerRow}>
        <SearchInput style={styles.search} placeholder="Search products..." value={search} onChangeText={setSearch} />
        {canAdd && (
          <Button title="+ Add" size="sm" onPress={() => router.push("/(app)/products/new")} />
        )}
      </View>
      {(canAdd || canEdit) && (
        <Pressable onPress={() => setShowTools((v) => !v)} hitSlop={6} style={{ marginBottom: theme.spacing.sm }}>
          <Text style={styles.categoriesLink}>{showTools ? "− Hide tools" : "+ Categories, prices, import"}</Text>
        </Pressable>
      )}
      {(canAdd || canEdit) && showTools && (
        <View style={styles.linksRow}>
          {canEdit && (
            <Pressable onPress={() => router.push("/(app)/products/categories")}>
              <Text style={styles.categoriesLink}>Manage Categories</Text>
            </Pressable>
          )}
          {canEdit && (
            <Pressable onPress={() => router.push("/(app)/products/bulk-price", { withAnchor: true })}>
              <Text style={styles.categoriesLink}>Change prices</Text>
            </Pressable>
          )}
          {canAdd && (
            <Pressable onPress={() => router.push("/(app)/products/import")}>
              <Text style={styles.categoriesLink}>Import CSV</Text>
            </Pressable>
          )}
        </View>
      )}

      {stockOn && (
      <SegmentedControl
        options={[
          { label: "All stock", value: "all" },
          { label: `Low stock (${lowCount})`, value: "low" },
          { label: `Out of stock (${outCount})`, value: "out" },
        ]}
        value={stockFilter}
        onChange={setStockFilter}
      />
      )}
      {categories.length > 0 && (
        <SegmentedControl
          options={[{ label: "All", value: "" }, ...categories.map((c) => ({ label: c.name, value: c.id }))]}
          value={categoryFilter}
          onChange={setCategoryFilter}
        />
      )}
      <FlatList

        refreshing={false}

        onRefresh={loadProducts}
        data={shownProducts}
        keyExtractor={(item) => item.id}
        style={listStyles.card}
        // Room under the last row so the floating New sale button never covers it.
        contentContainerStyle={isDesktop ? undefined : { paddingBottom: 80 }}
        ListHeaderComponent={isDesktop && products.length > 0 ? <ListHeader columns={stockOn ? COLUMNS : COLUMNS.slice(0, 2)} /> : null}
        ListEmptyComponent={
          !loaded ? (
            <View style={listStyles.emptyBox}>
              <Text style={listStyles.emptyText}>Loading…</Text>
            </View>
          ) : (
          <View style={listStyles.emptyBox}>
            <Text style={listStyles.emptyText}>
              {search.trim() ? "No products match your search." : stockFilter === "all" ? "No products yet." : "No products here."}
            </Text>
            {canAdd && stockFilter === "all" && !search.trim() && <Button title="Add Product" onPress={() => router.push("/(app)/products/new")} />}
          </View>
          )
        }
        renderItem={({ item }) => {
          const status = stockStatus(item);
          const price = `${formatCurrency(item.selling_price)}${item.unit_type !== "each" ? ` / ${item.unit}` : ""}`;
          const open = () => router.push(`/(app)/products/${item.id}`);
          if (isDesktop) {
            return (
              <ListRow onPress={open}>
                <View style={{ flex: 3, minWidth: 0 }}>
                  <Text style={listStyles.primary} numberOfLines={1}>{item.name}</Text>
                  {item.sku ? <Text style={listStyles.secondary}>SKU {item.sku}</Text> : null}
                </View>
                <Cell flex={1.2} align="right" style={listStyles.amount}>{price}</Cell>
                {stockOn && <Cell flex={1.4} align="right">{formatQuantity(item.stock_quantity, item)}</Cell>}
                {stockOn && (
                  <View style={{ flex: 1.2 }}>
                    <StatusPill tone={status.tone} label={status.label} />
                  </View>
                )}
              </ListRow>
            );
          }
          return (
            <ListRow onPress={open}>
              <View style={{ flex: 1, minWidth: 0 }}>
                <Text style={listStyles.primary} numberOfLines={1}>{item.name}</Text>
                <Text style={listStyles.secondary}>
                  {stockOn ? `${price} · ${formatQuantity(item.stock_quantity, item)} left` : price}
                </Text>
              </View>
              {stockOn && <StatusPill tone={status.tone} label={status.label} />}
            </ListRow>
          );
        }}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, padding: theme.spacing.lg, backgroundColor: theme.colors.background },
  centered: {
    flex: 1,
    justifyContent: "center",
    alignItems: "center",
    padding: theme.spacing.lg,
    backgroundColor: theme.colors.background,
  },
  headerRow: { flexDirection: "row", alignItems: "center", marginBottom: theme.spacing.sm },
  search: {
    marginRight: theme.spacing.sm,
  },
  linksRow: {
    flexDirection: "row",
    justifyContent: "space-between",
    marginBottom: theme.spacing.md,
  },
  categoriesLink: {
    color: theme.colors.secondary,
    fontWeight: "600",
  },
  card: {
    flexDirection: "row",
    alignItems: "center",
    backgroundColor: theme.colors.surface,
    borderRadius: theme.radius.md,
    borderWidth: 1,
    borderColor: theme.colors.border,
    padding: theme.spacing.md,
    marginBottom: theme.spacing.sm,
  },
  name: { fontSize: 16, fontWeight: "600", color: theme.colors.text },
  sku: { color: theme.colors.muted, fontSize: 12, marginTop: 2 },
  price: { color: theme.colors.text, marginTop: theme.spacing.xs },
  badge: { borderRadius: theme.radius.sm, paddingHorizontal: theme.spacing.sm, paddingVertical: 4 },
  badgeText: { color: "#fff", fontSize: 12, fontWeight: "600" },
  empty: { alignItems: "center", marginTop: theme.spacing.xl },
  emptyText: { color: theme.colors.muted, marginBottom: theme.spacing.md },
});
