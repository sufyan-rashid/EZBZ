import { Ionicons } from "@expo/vector-icons";
import { useFocusEffect, useRouter, type Href } from "expo-router";
import { useCallback, useState, type ReactNode } from "react";
import { Pressable, ScrollView, StyleSheet, View, type ViewStyle } from "react-native";
import { Text } from "../../../src/components/translated";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useBusiness } from "../../../src/hooks/useBusiness";
import { useSubscription } from "../../../src/hooks/useSubscription";
import { useOfflineSync } from "../../../src/hooks/useOfflineSync";
import { useNetwork } from "../../../src/hooks/useNetwork";
import { supabase } from "../../../src/lib/supabase";
import { can } from "../../../src/lib/permissions";
import { formatCurrency } from "../../../src/lib/currency";
import { PAYMENT_METHOD_LABELS } from "../../../src/lib/invoice";
import { theme } from "../../../src/lib/theme";
import { daysLeft, type BatchRow } from "../../../src/lib/expiry";
import { monoFont, tabularNums } from "../../../src/lib/fonts";
import { useIsDesktop } from "../../../src/hooks/useIsDesktop";
import AsyncStorage from "@react-native-async-storage/async-storage";
import { Linking } from "react-native";

const DISMISSED_KEY = "ezbz_dismissed_announcements";
type Announcement = { id: string; title: string; body: string | null };

type Stats = {
  today_sales: number;
  today_returns: number;
  today_orders: number;
  today_expenses: number;
  today_profit: number;
  total_outstanding: number;
  payment_breakdown: Record<string, number>;
};
type ChartDay = { day: string; total: number };
type LowStockProduct = {
  id: string;
  name: string;
  stock_quantity: number;
  low_stock_threshold: number;
};
type RecentOrder = {
  id: string;
  order_number: string;
  status: string;
  total: number;
  customers: { name: string } | null;
};

// Web's Pressable reports hover too; React Native's types only know `pressed`.
type PressState = { pressed: boolean; hovered?: boolean };

function localDateKey(date: Date) {
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}-${String(date.getDate()).padStart(2, "0")}`;
}

function compactAmount(value: number) {
  if (value >= 100000) return `${Math.round(value / 1000)}k`;
  if (value >= 1000) return `${(value / 1000).toFixed(1).replace(/\.0$/, "")}k`;
  return String(Math.round(value));
}

export default function Dashboard() {
  const insets = useSafeAreaInsets();
  const isDesktop = useIsDesktop();
  const { business, permissions, role } = useBusiness();
  const { hasModule } = useSubscription();
  const canSeeFinancials = can(permissions, "reports", "view");
  // What the shop's plan has decides which figures make sense here.
  const sells = hasModule("sales") || hasModule("invoice");
  const tracksStock = hasModule("stock");
  const isOwner = role === "Owner";
  const canViewOrders = can(permissions, "orders", "view") && sells;
  // Udhaar and expenses are the owner's own money even without the reports module.
  const showReceivables = hasModule("khata") && (canSeeFinancials || isOwner);
  const showExpenses = hasModule("expenses") && (canSeeFinancials || isOwner);
  const showProfit = canSeeFinancials && sells;
  const canAddOrder = can(permissions, "orders", "add");
  const canAddProduct = can(permissions, "products", "add");
  const canAddCustomer = can(permissions, "customers", "add");
  const canAddExpense = can(permissions, "expenses", "add");
  const canAddReturn = can(permissions, "returns", "add");
  const router = useRouter();
  const { isConnected } = useNetwork();
  const { pendingOrderCount, pendingOrderTotal, pendingReturnCount, pendingCustomerCount, pendingPaymentCount } =
    useOfflineSync();
  const [stats, setStats] = useState<Stats | null>(null);
  const todayReturns = Number(stats?.today_returns ?? 0);
  const [chartDays, setChartDays] = useState<7 | 30>(7);
  const [chartData, setChartData] = useState<ChartDay[]>([]);
  const [lowStock, setLowStock] = useState<LowStockProduct[]>([]);
  const [lowStockCount, setLowStockCount] = useState(0);
  const [lowStockLoaded, setLowStockLoaded] = useState(false);
  const [recentLoaded, setRecentLoaded] = useState(false);
  // Medicine batches still in stock that expire within the shop's alert time.
  const [expiring, setExpiring] = useState({ soon: 0, expired: 0 });
  const [recentOrders, setRecentOrders] = useState<RecentOrder[]>([]);
  const [noReceiptToday, setNoReceiptToday] = useState({ count: 0, amount: 0 });
  const [announcements, setAnnouncements] = useState<Announcement[]>([]);
  const [dismissed, setDismissed] = useState<string[]>([]);
  const [owedToSuppliers, setOwedToSuppliers] = useState(0);
  // First-days checklist for a new shop.
  const [setup, setSetup] = useState<{ products: number; customers: number; team: number; orders: number } | null>(null);
  const [setupHidden, setSetupHidden] = useState(true);

  const load = useCallback(async () => {
    if (!business) return;

    // This month's copies of repeating expenses (rent, salary) appear on their day.
    if (can(permissions, "expenses", "add")) await supabase.rpc("create_due_recurring_expenses", { p_business_id: business.id });

    // Everything below is independent, so it loads together instead of one
    // request after another (much faster on a slow phone connection).
    const tasks: Promise<unknown>[] = [];
    const task = (fn: () => Promise<unknown>) => tasks.push(fn().catch((e) => console.log("Dashboard load:", e?.message ?? e)));

    if (role === "Owner") task(async () => {
      const [pc, cc, mc, oc] = await Promise.all([
        supabase.from("products").select("id", { count: "exact", head: true }).eq("business_id", business.id),
        supabase.from("customers").select("id", { count: "exact", head: true }).eq("business_id", business.id),
        supabase.from("business_members").select("id", { count: "exact", head: true }).eq("business_id", business.id),
        supabase.from("orders").select("id", { count: "exact", head: true }).eq("business_id", business.id),
      ]);
      setSetup({ products: pc.count ?? 0, customers: cc.count ?? 0, team: mc.count ?? 0, orders: oc.count ?? 0 });
      try {
        setSetupHidden((await AsyncStorage.getItem(`ezbz_setup_done_${business.id}`)) === "1");
      } catch {
        setSetupHidden(false);
      }
    });

    task(async () => {
      const { data: statsData, error: statsError } = await supabase.rpc("get_dashboard_stats", {
        p_business_id: business.id,
      });
      if (statsError) console.log("Error fetching dashboard stats:", statsError.message);
      if (statsData && statsData[0]) setStats(statsData[0]);
    });

    task(async () => {
      const { data: chart, error: chartError } = await supabase.rpc("get_sales_chart", {
        p_business_id: business.id,
        p_days: chartDays,
      });
      if (chartError) console.log("Error fetching sales chart:", chartError.message);
      setChartData(chart ?? []);
    });

    task(async () => {
      const { data: lowStockData, error: lowStockError } = !tracksStock
        ? { data: [], error: null }
        : await supabase
        .from("products")
        .select("id, name, stock_quantity, low_stock_threshold")
        .eq("business_id", business.id)
        .eq("is_active", true)
        .order("stock_quantity", { ascending: true })
        .limit(20);
      if (lowStockError) console.log("Error fetching low stock products:", lowStockError.message);
      const allLowStock = (lowStockData ?? []).filter((p) => p.stock_quantity <= p.low_stock_threshold);
      setLowStockCount(allLowStock.length);
      setLowStock(allLowStock.slice(0, 5));
      setLowStockLoaded(true);
    });

    task(async () => {
      if (business.track_expiry) {
        const { data: batches } = await supabase.rpc("get_batch_stock", { p_business_id: business.id });
        const live = ((batches as BatchRow[] | null) ?? []).filter((b) => Number(b.remaining) > 0);
        const alertDays = business.expiry_alert_days ?? 180;
        setExpiring({
          expired: live.filter((b) => daysLeft(b.expiry_date) < 0).length,
          soon: live.filter((b) => daysLeft(b.expiry_date) >= 0 && daysLeft(b.expiry_date) <= alertDays).length,
        });
      } else {
        setExpiring({ soon: 0, expired: 0 });
      }
    });

    task(async () => {
      const { data: recentData, error: recentError } = await supabase
        .from("orders")
        .select("id, order_number, status, total, customers(name)")
        .eq("business_id", business.id)
        .order("created_at", { ascending: false })
        .limit(5);
      if (recentError) console.log("Error fetching recent orders:", recentError.message);
      setRecentOrders((recentData as any) ?? []);
      setRecentLoaded(true);
    });

    task(async () => {
      const { data: news } = await supabase
        .from("announcements")
        .select("id, title, body")
        .order("created_at", { ascending: false })
        .limit(3);
      setAnnouncements((news as Announcement[] | null) ?? []);
      try {
        setDismissed(JSON.parse((await AsyncStorage.getItem(DISMISSED_KEY)) ?? "[]"));
      } catch {
        setDismissed([]);
      }
    });

    if (can(permissions, "purchases", "view")) task(async () => {
      const { data: sup } = await supabase.rpc("get_suppliers_with_balance", { p_business_id: business.id });
      setOwedToSuppliers(((sup as { balance: number }[] | null) ?? []).reduce((s, r) => s + Math.max(0, Number(r.balance)), 0));
    });

    if (can(permissions, "returns", "view")) task(async () => {
      const startOfToday = new Date();
      startOfToday.setHours(0, 0, 0, 0);
      const { data: noReceipt } = await supabase
        .from("returns")
        .select("no_receipt_amount")
        .eq("business_id", business.id)
        .gt("no_receipt_amount", 0)
        .gte("created_at", startOfToday.toISOString());
      const rows = (noReceipt as { no_receipt_amount: number }[] | null) ?? [];
      setNoReceiptToday({ count: rows.length, amount: rows.reduce((s, r) => s + Number(r.no_receipt_amount), 0) });
    });

    await Promise.all(tasks);
  }, [business?.id, business?.track_expiry, business?.expiry_alert_days, chartDays, tracksStock]);

  useFocusEffect(
    useCallback(() => {
      load();
    }, [load]),
  );

  if (!can(permissions, "dashboard", "view")) {
    return (
      <View style={styles.centered}>
        <Text style={{ color: theme.colors.muted }}>
          You don&apos;t have permission to view the dashboard.
        </Text>
      </View>
    );
  }

  const go = (href: Href) => router.push(href, { withAnchor: true });
  const today = new Date();
  const todayKey = localDateKey(today);
  const dateLabel = today.toLocaleDateString(undefined, { weekday: "long", day: "numeric", month: "long" });

  // ---- Notices -------------------------------------------------------------

  const pendingParts: string[] = [];
  if (pendingOrderCount > 0) pendingParts.push(`${pendingOrderCount} sale${pendingOrderCount === 1 ? "" : "s"}`);
  if (pendingReturnCount > 0) pendingParts.push(`${pendingReturnCount} return${pendingReturnCount === 1 ? "" : "s"}`);
  if (pendingCustomerCount > 0)
    pendingParts.push(`${pendingCustomerCount} customer${pendingCustomerCount === 1 ? "" : "s"}`);
  if (pendingPaymentCount > 0)
    pendingParts.push(`${pendingPaymentCount} payment${pendingPaymentCount === 1 ? "" : "s"}`);
  const pendingLabel =
    pendingParts.length <= 1
      ? pendingParts[0]
      : `${pendingParts.slice(0, -1).join(", ")} and ${pendingParts[pendingParts.length - 1]}`;

  function dismiss(id: string) {
    const next = [...dismissed, id];
    setDismissed(next);
    AsyncStorage.setItem(DISMISSED_KEY, JSON.stringify(next)).catch(() => {});
  }

  // Today's figures as a WhatsApp message the owner can send to themselves
  // (or a partner) at closing time.
  function shareSummary() {
    const lines = [
      `*${business?.name ?? "EZBZ"}* — ${dateLabel}`,
      sells ? `Sales: ${formatCurrency(stats?.today_sales ?? 0)} (${stats?.today_orders ?? 0} orders)` : null,
      todayReturns > 0 ? `Returns: ${formatCurrency(todayReturns)}` : null,
      showExpenses ? `Expenses: ${formatCurrency(stats?.today_expenses ?? 0)}` : null,
      showProfit ? `Profit: ${formatCurrency(stats?.today_profit ?? 0)}` : null,
      ...Object.entries(stats?.payment_breakdown ?? {}).map(
        ([m, a]) => `${PAYMENT_METHOD_LABELS[m] ?? m}: ${formatCurrency(a as number)}`,
      ),
      showReceivables ? `Udhaar (total): ${formatCurrency(stats?.total_outstanding ?? 0)}` : null,
      lowStockCount > 0 ? `Low stock: ${lowStock.map((p) => p.name).join(", ")}` : null,
      "— EZBZ",
    ].filter(Boolean);
    Linking.openURL(`https://wa.me/?text=${encodeURIComponent(lines.join("\n"))}`);
  }

  const setupSteps = setup
    ? [
        // Only steps for modules in the shop's plan.
        ...(can(permissions, "products", "add")
          ? [{ done: setup.products > 0, label: "Add your products", href: "/(app)/products/new" as Href }]
          : []),
        ...(hasModule("sales")
          ? [{ done: setup.orders > 0, label: "Make your first sale", href: "/(app)/orders/new" as Href }]
          : hasModule("invoice")
            ? [{ done: setup.orders > 0, label: "Make your first bill", href: "/(app)/orders/invoice" as Href }]
            : []),
        ...(hasModule("khata")
          ? [{ done: setup.customers > 0, label: "Add a customer for udhaar", href: "/(app)/customers/new" as Href }]
          : []),
        { done: !!business?.phone, label: "Add your shop's phone and address", href: "/(app)/more/settings" as Href },
        { done: setup.team > 1, label: "Invite your staff", href: "/(app)/more/team/invite" as Href },
      ]
    : [];
  const setupLeft = setupSteps.filter((x) => !x.done).length;
  const setupCard =
    setup && !setupHidden && setupLeft > 0 ? (
      <Card title={`Get started · ${setupSteps.length - setupLeft} of ${setupSteps.length} done`} action="Hide" onAction={() => {
        setSetupHidden(true);
        if (business) AsyncStorage.setItem(`ezbz_setup_done_${business.id}`, "1").catch(() => {});
      }}>
        {setupSteps.map((x, i) => (
          <Pressable
            key={x.label}
            onPress={() => !x.done && go(x.href)}
            style={[styles.row, i === setupSteps.length - 1 && styles.rowLast]}
          >
            <Ionicons
              name={x.done ? "checkmark-circle" : "ellipse-outline"}
              size={18}
              color={x.done ? theme.colors.success : theme.colors.muted}
            />
            <Text style={[styles.rowText, { flex: 1 }, x.done && { color: theme.colors.muted, textDecorationLine: "line-through" }]}>
              {x.label}
            </Text>
            {!x.done && <Ionicons name="chevron-forward" size={16} color={theme.colors.muted} />}
          </Pressable>
        ))}
      </Card>
    ) : null;

  // Low stock as a WhatsApp order list for the supplier.
  function sendOrderList() {
    const lines = [
      `*${business?.name ?? ""}* — order list`,
      ...lowStock.map((p) => `• ${p.name}: ${Math.max(Number(p.low_stock_threshold) * 2 - Number(p.stock_quantity), 1)}`),
      "Shukriya!",
    ];
    Linking.openURL(`https://wa.me/?text=${encodeURIComponent(lines.join("\n"))}`);
  }

  const notices = (
    <>
      {setupCard}
      {announcements
        .filter((a) => !dismissed.includes(a.id))
        .map((a) => (
          <Notice
            key={a.id}
            icon="megaphone-outline"
            color={theme.colors.primary}
            text={a.body ? `${a.title}: ${a.body}` : a.title}
            action="Hide"
            onPress={() => dismiss(a.id)}
          />
        ))}
      {!isConnected && (
        <Notice
          icon="cloud-offline-outline"
          color={theme.colors.muted}
          text="You're offline. Sales and returns are saved on this device and sync automatically"
        />
      )}
      {pendingLabel && (
        <Notice
          icon="sync-outline"
          color={theme.colors.secondary}
          text={`${pendingLabel} waiting to sync${pendingOrderTotal > 0 ? ` (~${formatCurrency(pendingOrderTotal)})` : ""}. Today's numbers don't include them yet`}
          action="Review"
          onPress={() => go("/(app)/more/pending-sync")}
        />
      )}
      {/* Checked again here: the first load can run before the plan is known. */}
      {noReceiptToday.count > 0 && hasModule("sales") && can(permissions, "returns", "view") && (
        <Notice
          icon="receipt-outline"
          color={theme.colors.warning}
          text={`${noReceiptToday.count} return${noReceiptToday.count === 1 ? "" : "s"} without a receipt today (${formatCurrency(noReceiptToday.amount)})`}
          action="View"
          onPress={() => go("/(app)/more/returns")}
        />
      )}
      {owedToSuppliers > 0 && hasModule("purchases") && can(permissions, "purchases", "view") && (
        <Notice
          icon="cube-outline"
          color={theme.colors.textSecondary}
          text={`You owe suppliers ${formatCurrency(owedToSuppliers)}`}
          action="View"
          onPress={() => go("/(app)/more/purchases")}
        />
      )}
      {expiring.expired > 0 && hasModule("expiry") && (
        <Notice
          icon="warning-outline"
          color={theme.colors.error}
          text={`${expiring.expired} batches have expired. Don't sell them.`}
          action="View"
          onPress={() => router.push("/(app)/more/expiry" as any)}
        />
      )}
      {expiring.soon > 0 && hasModule("expiry") && (
        <Notice
          icon="time-outline"
          color={theme.colors.warning}
          text={`${expiring.soon} batches expire soon. Sell them first.`}
          action="View"
          onPress={() => router.push("/(app)/more/expiry" as any)}
        />
      )}
      {lowStockCount > 0 && (
        <Notice
          icon="alert-circle-outline"
          color={theme.colors.warning}
          text={`${lowStockCount} product${lowStockCount === 1 ? " is" : "s are"} low or out of stock`}
          action="View"
          onPress={() => router.push("/(app)/products")}
        />
      )}
    </>
  );

  // ---- Figures -------------------------------------------------------------

  const profit = Number(stats?.today_profit ?? 0);
  // A dash until the figures arrive, so nobody reads a false "Rs. 0".
  const money = (v: number | null | undefined) => (stats ? formatCurrency(v ?? 0) : "—");
  const statSales = (
    <Stat
      key="sales"
      label="Sales"
      value={money(stats?.today_sales)}
      sub={todayReturns > 0 ? `${formatCurrency((stats?.today_sales ?? 0) - todayReturns)} after returns` : undefined}
      onPress={canViewOrders ? () => router.push("/(app)/orders") : undefined}
    />
  );
  const ordersToday = Number(stats?.today_orders ?? 0);
  const statSalesPhone = (
    <Stat
      key="sales"
      label="Sales"
      value={money(stats?.today_sales)}
      sub={
        !stats
          ? undefined
          : todayReturns > 0
            ? `${formatCurrency((stats?.today_sales ?? 0) - todayReturns)} after returns`
            : `${ordersToday} ${ordersToday === 1 ? "sale" : "sales"}`
      }
      onPress={canViewOrders ? () => router.push("/(app)/orders") : undefined}
    />
  );
  const statReturns = (
    <Stat
      key="returns"
      label="Returns"
      value={money(todayReturns)}
      onPress={can(permissions, "returns", "view") ? () => go("/(app)/more/returns") : undefined}
    />
  );
  const statOrders = (
    <Stat
      key="orders"
      label="Orders"
      value={stats ? String(stats.today_orders ?? 0) : "—"}
      onPress={canViewOrders ? () => router.push("/(app)/orders") : undefined}
    />
  );
  const statExpenses = (
    <Stat
      key="expenses"
      label="Expenses"
      value={money(stats?.today_expenses)}
      onPress={can(permissions, "expenses", "view") ? () => go("/(app)/more/expenses") : undefined}
    />
  );
  const statProfit = (
    <Stat
      key="profit"
      label="Profit"
      value={money(profit)}
      valueColor={profit > 0 ? theme.colors.success : profit < 0 ? theme.colors.error : undefined}
      onPress={() => go("/(app)/more/reports")}
    />
  );
  const statReceivables = (
    <Stat
      key="receivables"
      label="Receivables"
      value={money(stats?.total_outstanding)}
      sub="Owed by customers, all time"
      onPress={can(permissions, "customers", "view") ? () => router.push("/(app)/customers") : undefined}
    />
  );

  const statUdhaarPhone = (
    <Stat
      key="udhaar"
      label="Udhaar"
      value={money(stats?.total_outstanding)}
      sub="Customers owe you"
      valueColor={Number(stats?.total_outstanding ?? 0) > 0 ? theme.colors.warning : undefined}
      onPress={can(permissions, "customers", "view") ? () => router.push("/(app)/customers") : undefined}
    />
  );

  // ---- Sales chart ---------------------------------------------------------

  const totals = chartData.map((d) => Number(d.total));
  const maxChartValue = Math.max(...totals, 1);
  const periodTotal = totals.reduce((sum, v) => sum + v, 0);
  const plotHeight = isDesktop ? 200 : 120;
  const chartCard = (
    <Card style={isDesktop ? styles.flex2 : undefined}>
      <View style={styles.chartHeader}>
        <View style={styles.shrink}>
          <Text style={styles.cardTitle}>Sales</Text>
          <Text style={[styles.chartTotal, tabularNums]}>{formatCurrency(periodTotal)}</Text>
          <Text style={styles.caption}>Last {chartDays} days</Text>
        </View>
        <View style={styles.segmented}>
          {([7, 30] as const).map((days) => (
            <Pressable
              key={days}
              onPress={() => setChartDays(days)}
              style={[styles.segment, chartDays === days && styles.segmentActive]}
              accessibilityRole="button"
              accessibilityState={{ selected: chartDays === days }}
            >
              <Text style={[styles.segmentText, chartDays === days && styles.segmentTextActive]}>{days} days</Text>
            </Pressable>
          ))}
        </View>
      </View>

      <View style={styles.chartBody}>
        <View style={[styles.gridLine, { top: 0 }]} />
        <View style={[styles.gridLine, { top: plotHeight / 2 }]} />
        <View style={[styles.gridLine, { top: plotHeight }]} />
        {maxChartValue > 1 && <Text style={styles.gridLabel}>{compactAmount(maxChartValue)}</Text>}
        <View style={styles.chartColumns}>
          {chartData.map((d, i) => {
            const value = Number(d.total);
            const isToday = d.day === todayKey;
            const showLabel = chartDays === 7 || isToday || (chartData.length - 1 - i) % 5 === 0;
            const date = new Date(d.day + "T00:00:00");
            const dayLabel =
              chartDays === 7
                ? date.toLocaleDateString(undefined, { weekday: "short" })
                : String(date.getDate());
            return (
              <View key={d.day} style={styles.chartColumn}>
                <View style={[styles.plot, { height: plotHeight }]}>
                  {chartDays === 7 && value > 0 && (
                    <Text style={[styles.barValue, isToday && styles.barValueToday]} numberOfLines={1}>
                      {compactAmount(value)}
                    </Text>
                  )}
                  <View
                    style={[
                      styles.bar,
                      chartDays === 30 && styles.barNarrow,
                      isToday && styles.barToday,
                      value === 0 && styles.barEmpty,
                      { height: Math.max((value / maxChartValue) * (plotHeight - 20), 2) },
                    ]}
                  />
                </View>
                <Text style={[styles.dayLabel, isToday && styles.dayLabelToday]} numberOfLines={1}>
                  {showLabel ? (isToday ? "Today" : dayLabel) : " "}
                </Text>
              </View>
            );
          })}
        </View>
      </View>
    </Card>
  );

  // ---- Lists ---------------------------------------------------------------

  const breakdown = Object.entries(stats?.payment_breakdown ?? {});
  // Money comes in only through sales, bills or the khata.
  const collectionCard = !(sells || hasModule("khata")) ? null : (
    <Card title="Collected today">
      {breakdown.length === 0 ? (
        <Text style={styles.empty}>{sells ? "No sales yet today" : "Nothing collected yet today"}</Text>
      ) : (
        <>
          {breakdown.map(([method, amount], i) => (
            <View key={method} style={[styles.row, i === breakdown.length - 1 && styles.rowLast]}>
              <Text style={styles.rowText}>{PAYMENT_METHOD_LABELS[method] ?? method}</Text>
              <Text style={[styles.rowAmount, tabularNums]}>{formatCurrency(amount as number)}</Text>
            </View>
          ))}
          <Text style={styles.footnote}>Money received minus refunds paid out today</Text>
        </>
      )}
    </Card>
  );

  const lowStockCard = tracksStock ? (
    <Card
      title="Low stock"
      action={lowStockCount > lowStock.length ? `View all ${lowStockCount}` : undefined}
      onAction={() => router.push("/(app)/products")}
    >
      {lowStock.length === 0 ? (
        <Text style={styles.empty}>{lowStockLoaded ? "Nothing low on stock right now" : "Loading…"}</Text>
      ) : (
        lowStock.map((p, i) => (
          <View key={p.id} style={[styles.row, i === lowStock.length - 1 && styles.rowLast]}>
            <Text style={[styles.rowText, styles.shrink]} numberOfLines={1}>
              {p.name}
            </Text>
            <Text
              style={[
                styles.rowMeta,
                tabularNums,
                { color: p.stock_quantity <= 0 ? theme.colors.error : theme.colors.warning },
              ]}
            >
              {p.stock_quantity <= 0 ? "Out of stock" : `${p.stock_quantity} left`}
            </Text>
          </View>
        ))
      )}
      {lowStock.length > 0 && (
        <Pressable onPress={sendOrderList} style={{ marginTop: 10 }}>
          <Text style={styles.cardAction}>Send order list on WhatsApp</Text>
        </Pressable>
      )}
    </Card>
  ) : null;

  const recentCard = canViewOrders ? (
    <Card
      title="Recent orders"
      action={recentOrders.length > 0 ? "View all" : undefined}
      onAction={() => router.push("/(app)/orders")}
      style={isDesktop ? styles.flex2 : undefined}
    >
      {recentOrders.length === 0 ? (
        <Text style={styles.empty}>{recentLoaded ? "No orders yet" : "Loading…"}</Text>
      ) : (
        recentOrders.map((o, i) => (
          <Pressable
            key={o.id}
            onPress={() => go(`/(app)/orders/${o.id}`)}
            style={(s) => [
              styles.row,
              styles.orderRow,
              i === recentOrders.length - 1 && styles.rowLast,
              (s as PressState).hovered && styles.rowHover,
            ]}
          >
            <View style={styles.shrink}>
              <Text style={styles.rowText} numberOfLines={1}>
                {o.customers?.name ?? "Walk-in"}
              </Text>
              <Text style={styles.orderNumber}>{o.order_number}</Text>
            </View>
            <View style={styles.alignEnd}>
              <Text
                style={[
                  styles.rowAmount,
                  tabularNums,
                  o.status === "cancelled" && styles.amountCancelled,
                ]}
              >
                {formatCurrency(o.total)}
              </Text>
              {o.status !== "completed" && (
                <Text style={styles.orderStatus}>{o.status.charAt(0).toUpperCase() + o.status.slice(1)}</Text>
              )}
            </View>
          </Pressable>
        ))
      )}
    </Card>
  ) : null;

  // On a phone "New sale" sits in the header; on desktop it lives in the side menu.
  type QuickAction = { icon: keyof typeof Ionicons.glyphMap; label: string; href: Href; allowed: boolean };
  const quickActions = (
    [
      { icon: "pricetag-outline", label: "Add product", href: "/(app)/products/new", allowed: canAddProduct },
      { icon: "person-add-outline", label: "Add customer", href: "/(app)/customers/new", allowed: canAddCustomer },
      { icon: "wallet-outline", label: "Add expense", href: "/(app)/more/expenses/new", allowed: canAddExpense },
      { icon: "return-down-back-outline", label: "Record return", href: "/(app)/more/returns/new", allowed: canAddReturn },
    ] satisfies QuickAction[]
  ).filter((a) => a.allowed);

  const quickActionsBlock =
    quickActions.length > 0 ? (
      <View>
        <Text style={styles.sectionLabel}>Quick actions</Text>
        <View style={[styles.actions, isDesktop && styles.actionsDesktop]}>
          {quickActions.map((a) => (
            <Pressable
              key={a.label}
              onPress={() => go(a.href)}
              style={(s) => [
                styles.action,
                !isDesktop && styles.actionMobile,
                (s as PressState).hovered && styles.actionHover,
                s.pressed && styles.pressed,
              ]}
            >
              <Ionicons name={a.icon} size={isDesktop ? 16 : 20} color={isDesktop ? theme.colors.textSecondary : theme.colors.primary} />
              <Text style={[styles.actionText, !isDesktop && { fontSize: 15, fontWeight: "600" }]}>{a.label}</Text>
            </Pressable>
          ))}
        </View>
      </View>
    ) : null;

  // ---- Page ----------------------------------------------------------------

  const header = (
    <View style={styles.header}>
      <View style={styles.shrink}>
        <Text style={[styles.title, isDesktop && styles.titleDesktop]}>Today</Text>
        <Text style={styles.subtitle} numberOfLines={1}>
          {business?.name ? `${business.name} · ` : ""}
          {dateLabel}
        </Text>
      </View>
      <Pressable
        style={({ pressed }) => [styles.shareButton, pressed && styles.pressed]}
        onPress={shareSummary}
        accessibilityRole="button"
        accessibilityLabel="Share today's summary on WhatsApp"
      >
        <Ionicons name="logo-whatsapp" size={16} color={theme.colors.textSecondary} />
        {isDesktop && <Text style={styles.shareText}>Share today</Text>}
      </Pressable>
      {/* On phones New sale is the floating button above the tabs. */}
    </View>
  );

  return (
    <ScrollView
      style={styles.screen}
      contentContainerStyle={[
        styles.container,
        { paddingTop: insets.top + (isDesktop ? 32 : 20) },
        // Room under the last card so the floating New sale button never covers it.
        !isDesktop && { paddingBottom: 96 },
        isDesktop && styles.containerDesktop,
      ]}
    >
      {header}
      {notices}

      {isDesktop ? (
        <>
          <View style={styles.rowDesktop}>
            {sells && statSales}
            {sells && statOrders}
            {hasModule("sales") && statReturns}
            {showExpenses && statExpenses}
            {!sells && showReceivables && statReceivables}
          </View>
          {sells && (
            <View style={styles.rowDesktop}>
              {chartCard}
              {(showProfit || showReceivables) && (
                <View style={styles.sideColumn}>
                  {showProfit && statProfit}
                  {showReceivables && statReceivables}
                </View>
              )}
            </View>
          )}
          <View style={[styles.rowDesktop, styles.alignStart]}>
            {recentCard}
            <View style={styles.sideColumn}>
              {collectionCard}
              {lowStockCard}
            </View>
          </View>
          {quickActionsBlock}
        </>
      ) : (
        <>
          <View style={styles.statGrid}>
            {sells && statSalesPhone}
            {showReceivables && statUdhaarPhone}
            {showProfit && statProfit}
            {showExpenses && statExpenses}
          </View>
          {/* The everyday jobs right under the figures, not at the bottom. */}
          {quickActionsBlock}
          {lowStockCard}
          {collectionCard}
          {recentCard}
          {sells && chartCard}
        </>
      )}
    </ScrollView>
  );
}

// ---- Pieces ----------------------------------------------------------------

function Card({
  title,
  action,
  onAction,
  style,
  children,
}: {
  title?: string;
  action?: string;
  onAction?: () => void;
  style?: ViewStyle;
  children: ReactNode;
}) {
  return (
    <View style={[styles.card, style]}>
      {(title || action) && (
        <View style={styles.cardHeader}>
          {title ? <Text style={styles.cardTitle}>{title}</Text> : <View />}
          {action && (
            <Pressable onPress={onAction} hitSlop={8}>
              <Text style={styles.cardAction}>{action}</Text>
            </Pressable>
          )}
        </View>
      )}
      {children}
    </View>
  );
}

function Stat({
  label,
  value,
  sub,
  valueColor,
  onPress,
}: {
  label: string;
  value: string;
  sub?: string;
  valueColor?: string;
  onPress?: () => void;
}) {
  // Desktop rows share the width evenly; phones use a two-column grid.
  const isDesktop = useIsDesktop();
  return (
    <Pressable
      onPress={onPress}
      disabled={!onPress}
      style={(s) => [styles.card, styles.stat, isDesktop && styles.statFill, (s as PressState).hovered && styles.cardHover]}
    >
      <Text style={styles.statLabel}>{label}</Text>
      <Text style={[styles.statValue, tabularNums, valueColor ? { color: valueColor } : null]} numberOfLines={1}>
        {value}
      </Text>
      {sub && <Text style={styles.caption}>{sub}</Text>}
    </Pressable>
  );
}

function Notice({
  icon,
  color,
  text,
  action,
  onPress,
}: {
  icon: keyof typeof Ionicons.glyphMap;
  color: string;
  text: string;
  action?: string;
  onPress?: () => void;
}) {
  return (
    <Pressable
      onPress={onPress}
      disabled={!onPress}
      style={(s) => [styles.notice, (s as PressState).hovered && styles.cardHover]}
    >
      <Ionicons name={icon} size={18} color={color} />
      <Text style={styles.noticeText}>{text}</Text>
      {action && <Text style={styles.cardAction}>{action}</Text>}
    </Pressable>
  );
}

const CARD_RADIUS = 12;

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: theme.colors.background },
  container: { padding: 16, paddingBottom: 32, gap: 12 },
  containerDesktop: {
    paddingHorizontal: 32,
    paddingBottom: 48,
    gap: 16,
    width: "100%",
    maxWidth: 1360,
    alignSelf: "center",
  },
  centered: {
    flex: 1,
    justifyContent: "center",
    alignItems: "center",
    padding: theme.spacing.lg,
    backgroundColor: theme.colors.background,
  },
  shrink: { flexShrink: 1, minWidth: 0 },
  alignEnd: { alignItems: "flex-end" },
  alignStart: { alignItems: "flex-start" },
  flex2: { flex: 2, minWidth: 0 },
  pressed: { transform: [{ scale: 0.98 }] },

  // Header
  header: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: 12,
    marginBottom: 8,
  },
  title: { fontSize: 24, fontWeight: "600", color: theme.colors.text },
  titleDesktop: { fontSize: 28 },
  subtitle: { fontSize: 14, color: theme.colors.muted, marginTop: 4 },
  newSale: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    height: 40,
    paddingHorizontal: 16,
    borderRadius: 8,
    backgroundColor: theme.colors.primary,
  },
  newSaleText: { color: "#fff", fontSize: 14, fontWeight: "500" },
  shareButton: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    height: 40,
    paddingHorizontal: 12,
    borderRadius: 8,
    borderWidth: 1,
    borderColor: theme.colors.border,
    backgroundColor: theme.colors.surface,
    marginLeft: "auto",
  },
  shareText: { fontSize: 14, color: theme.colors.text },

  // Notices
  notice: {
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
    paddingVertical: 12,
    paddingHorizontal: 16,
    backgroundColor: theme.colors.surface,
    borderWidth: 1,
    borderColor: theme.colors.border,
    borderRadius: 10,
  },
  noticeText: { flex: 1, fontSize: 14, color: theme.colors.text },

  // Cards
  card: {
    backgroundColor: theme.colors.surface,
    borderRadius: CARD_RADIUS,
    borderWidth: 1,
    borderColor: theme.colors.border,
    padding: 16,
  },
  cardHover: { borderColor: "#CBD5E1" },
  cardHeader: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    marginBottom: 8,
  },
  cardTitle: { fontSize: 15, fontWeight: "600", color: theme.colors.text },
  cardAction: { fontSize: 13, fontWeight: "500", color: theme.colors.primary },
  caption: { fontSize: 12, color: theme.colors.muted, marginTop: 4 },
  empty: { fontSize: 14, color: theme.colors.muted, paddingVertical: 8 },
  footnote: { fontSize: 12, color: theme.colors.muted, marginTop: 12 },

  // Stats
  statGrid: { flexDirection: "row", flexWrap: "wrap", justifyContent: "space-between", rowGap: 12 },
  stat: { width: "48.5%", minHeight: 88, justifyContent: "center" },
  statFill: { width: "auto", flex: 1 },
  statLabel: { fontSize: 13, color: theme.colors.muted },
  statValue: { fontSize: 22, fontWeight: "600", color: theme.colors.text, marginTop: 6 },

  // Desktop grid
  rowDesktop: { flexDirection: "row", gap: 16, alignItems: "stretch" },
  sideColumn: { flex: 1, minWidth: 0, gap: 16 },

  // Chart
  chartHeader: { flexDirection: "row", justifyContent: "space-between", alignItems: "flex-start", gap: 12 },
  chartTotal: { fontSize: 22, fontWeight: "600", color: theme.colors.text, marginTop: 6 },
  segmented: {
    flexDirection: "row",
    padding: 2,
    borderRadius: 8,
    backgroundColor: theme.colors.raised,
  },
  segment: { paddingHorizontal: 12, height: 28, justifyContent: "center", borderRadius: 6 },
  segmentActive: {
    backgroundColor: theme.colors.surface,
    shadowColor: "#000",
    shadowOpacity: 0.06,
    shadowRadius: 2,
    shadowOffset: { width: 0, height: 1 },
  },
  segmentText: { fontSize: 13, color: theme.colors.muted },
  segmentTextActive: { color: theme.colors.text, fontWeight: "500" },
  chartBody: { marginTop: 20 },
  gridLine: { position: "absolute", left: 0, right: 0, height: 1, backgroundColor: theme.colors.raised },
  gridLabel: { position: "absolute", top: 4, left: 0, fontSize: 11, color: theme.colors.muted, fontFamily: monoFont },
  chartColumns: { flexDirection: "row" },
  chartColumn: { flex: 1, alignItems: "center", minWidth: 0 },
  plot: { width: "100%", alignItems: "center", justifyContent: "flex-end" },
  bar: {
    width: "56%",
    maxWidth: 48,
    backgroundColor: "#CBD5E1",
    borderTopLeftRadius: 4,
    borderTopRightRadius: 4,
  },
  barNarrow: { width: "64%", borderTopLeftRadius: 2, borderTopRightRadius: 2 },
  barToday: { backgroundColor: theme.colors.primary },
  barEmpty: { backgroundColor: theme.colors.border },
  barValue: { fontSize: 11, color: theme.colors.muted, marginBottom: 4, fontFamily: monoFont },
  barValueToday: { color: theme.colors.text },
  dayLabel: { fontSize: 11, color: theme.colors.muted, marginTop: 8 },
  dayLabelToday: { color: theme.colors.primary, fontWeight: "500" },

  // Rows
  row: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    gap: 12,
    paddingVertical: 10,
    borderBottomWidth: 1,
    borderBottomColor: theme.colors.raised,
  },
  rowLast: { borderBottomWidth: 0 },
  rowHover: { backgroundColor: theme.colors.background },
  orderRow: { marginHorizontal: -8, paddingHorizontal: 8, borderRadius: 6 },
  rowText: { fontSize: 14, color: theme.colors.text },
  rowAmount: { fontSize: 14, color: theme.colors.text, fontWeight: "500" },
  rowMeta: { fontSize: 13, fontWeight: "500" },
  orderNumber: { fontSize: 12, color: theme.colors.muted, marginTop: 2, fontFamily: monoFont },
  orderStatus: { fontSize: 12, color: theme.colors.muted, marginTop: 2 },
  amountCancelled: { color: theme.colors.muted, textDecorationLine: "line-through" },

  // Quick actions
  sectionLabel: { fontSize: 13, color: theme.colors.muted, marginTop: 8, marginBottom: 8 },
  actions: { flexDirection: "row", flexWrap: "wrap", justifyContent: "space-between", rowGap: 8 },
  actionsDesktop: { justifyContent: "flex-start", gap: 8 },
  action: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    height: 40,
    paddingHorizontal: 16,
    borderRadius: 8,
    borderWidth: 1,
    borderColor: theme.colors.border,
    backgroundColor: theme.colors.surface,
  },
  // Bigger on phones: easy to hit with a thumb while serving a customer.
  actionMobile: { width: "48.5%", height: 52 },
  actionHover: { backgroundColor: theme.colors.background },
  actionText: { fontSize: 14, color: theme.colors.text },
});
