import { useFocusEffect } from "expo-router";
import { useCallback, useState } from "react";
import { FlatList, View } from "react-native";
import { Text } from "../../../../src/components/translated";
import { supabase } from "../../../../src/lib/supabase";
import { useBusiness } from "../../../../src/hooks/useBusiness";
import { formatCurrency } from "../../../../src/lib/currency";
import { formStyles } from "../../../../src/lib/formStyles";
import { theme } from "../../../../src/lib/theme";
import { SegmentedControl } from "../../../../src/components/segmented-control";
import { ListRow, StatusPill, listStyles } from "../../../../src/components/list-table";

type Entry = { id: string; action: string; details: Record<string, any>; created_at: string; user_name: string };

const FILTERS = [
  { label: "All", value: "all" },
  { label: "Money", value: "money" },
  { label: "Stock", value: "stock" },
  { label: "Team", value: "team" },
] as const;

const GROUP: Record<string, "money" | "stock" | "team"> = {
  discount_given: "money",
  price_changed: "money",
  order_cancelled: "money",
  return_no_receipt: "money",
  price_updated: "money",
  customer_deleted: "team",
  permissions_changed: "team",
  stock_adjusted: "stock",
  stock_loss: "stock",
  purchase_cancelled: "stock",
  supplier_return: "stock",
};

// One line saying what happened, in plain words.
function describe(e: Entry): { title: string; tone: "warning" | "error" | "muted" | "success" } {
  const d = e.details ?? {};
  switch (e.action) {
    case "discount_given":
      return { title: `Gave ${formatCurrency(d.discount)} discount on ${d.order}`, tone: "warning" };
    case "price_changed":
      return { title: `Sold ${d.product} at ${formatCurrency(d.to)} instead of ${formatCurrency(d.from)} (${d.order})`, tone: "warning" };
    case "order_cancelled":
      return { title: `Cancelled order ${d.order} (${formatCurrency(d.total)})`, tone: "error" };
    case "return_no_receipt":
      return { title: `Return without receipt ${d.return}: ${formatCurrency(d.amount)}`, tone: "error" };
    case "price_updated":
      return { title: `Changed price of ${d.product}: ${formatCurrency(d.from)} → ${formatCurrency(d.to)}`, tone: "muted" };
    case "stock_adjusted":
      return { title: `Changed stock of ${d.product}: ${d.from} → ${d.to}${d.reason ? ` (${d.reason})` : ""}`, tone: "muted" };
    case "stock_loss":
      return { title: `Wrote off ${Math.abs(Number(d.change))} of ${d.product}${d.reason ? ` (${d.reason})` : ""}`, tone: "warning" };
    case "customer_deleted":
      return { title: `Deleted customer ${d.customer}`, tone: "error" };
    case "permissions_changed":
      return { title: `Changed access for ${d.member ?? "a team member"}`, tone: "muted" };
    case "purchase_cancelled":
      return { title: `Cancelled purchase ${d.purchase} (${formatCurrency(d.total)})`, tone: "warning" };
    case "supplier_return":
      return { title: `Returned stock to a supplier (${formatCurrency(d.total)})`, tone: "muted" };
    default:
      return { title: e.action, tone: "muted" };
  }
}

const TONE_LABEL = { warning: "Check", error: "Important", muted: "Info", success: "OK" } as const;

export default function Activity() {
  const { business } = useBusiness();
  const [rows, setRows] = useState<Entry[]>([]);
  const [error, setError] = useState("");
  const [filter, setFilter] = useState<(typeof FILTERS)[number]["value"]>("all");

  const load = useCallback(async () => {
    if (!business) return;
    const { data, error } = await supabase.rpc("get_activity", { p_business_id: business.id, p_limit: 300 });
    if (error) setError(error.message);
    setRows((data as Entry[] | null) ?? []);
  }, [business?.id]);

  useFocusEffect(
    useCallback(() => {
      load();
    }, [load]),
  );

  const visible = filter === "all" ? rows : rows.filter((r) => GROUP[r.action] === filter);

  return (
    <View style={[formStyles.screen, { padding: theme.spacing.lg }]}>
      <Text style={formStyles.hint}>
        Discounts, price changes, cancellations, returns without receipt, stock changes and team changes, with who did them.
      </Text>
      <SegmentedControl options={FILTERS} value={filter} onChange={setFilter} />
      {error ? <Text style={{ color: theme.colors.error }}>{error}</Text> : null}
      <FlatList
        data={visible}
        keyExtractor={(r) => r.id}
        style={listStyles.card}
        ListEmptyComponent={
          <View style={listStyles.emptyBox}>
            <Text style={listStyles.emptyText}>Nothing recorded yet.</Text>
          </View>
        }
        renderItem={({ item }) => {
          const { title, tone } = describe(item);
          return (
            <ListRow>
              <View style={{ flex: 1, minWidth: 0 }}>
                <Text style={listStyles.primary}>{title}</Text>
                <Text style={listStyles.secondary}>
                  {item.user_name} · {new Date(item.created_at).toLocaleString()}
                </Text>
              </View>
              {tone !== "muted" && <StatusPill tone={tone} label={TONE_LABEL[tone]} />}
            </ListRow>
          );
        }}
      />
    </View>
  );
}
