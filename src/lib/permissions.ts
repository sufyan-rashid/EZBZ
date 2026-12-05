export type PermissionAction = "view" | "add" | "edit" | "delete";
// Most features hold true/false per action; "sales" also holds number limits.
export type FeaturePermissions = Partial<Record<string, boolean | number | null>>;
export type GranularPermissions = Record<string, FeaturePermissions | undefined>;

// Which actions are meaningful for each feature. Only these render as
// checkboxes in the Team invite/edit screens, and only these are ever checked.
export const FEATURE_ACTIONS: Record<string, PermissionAction[]> = {
  dashboard: ["view"],
  orders: ["view", "add", "edit", "delete"],
  customers: ["view", "add", "edit", "delete"],
  products: ["view", "add", "edit", "delete"],
  inventory: ["view", "edit"],
  expenses: ["view", "add", "edit", "delete"],
  reports: ["view"],
  returns: ["view", "add"],
  purchases: ["view", "add"],
  team: ["view", "add", "edit", "delete"],
  settings: ["view", "edit"],
  data: ["view"],
};

export const FEATURE_LABELS: Record<string, string> = {
  dashboard: "Dashboard",
  orders: "Orders",
  customers: "Customers",
  products: "Products",
  inventory: "Inventory",
  expenses: "Expenses",
  reports: "Reports",
  returns: "Returns",
  purchases: "Purchases",
  team: "Team",
  settings: "Business Settings",
  data: "Data",
};

export function can(
  permissions: GranularPermissions | undefined | null,
  feature: string,
  action: PermissionAction,
): boolean {
  return !!permissions?.[feature]?.[action];
}

export function fullAccessPermissions(): GranularPermissions {
  const result: GranularPermissions = {};
  for (const feature of Object.keys(FEATURE_ACTIONS)) {
    const entry: FeaturePermissions = {};
    for (const action of FEATURE_ACTIONS[feature]) entry[action] = true;
    result[feature] = entry;
  }
  return result;
}

export function countGrantedActions(permissions: GranularPermissions | undefined | null): number {
  if (!permissions) return 0;
  let count = 0;
  for (const feature of Object.values(permissions)) {
    if (!feature) continue;
    count += Object.values(feature).filter((v) => v === true).length;
  }
  return count;
}

export function getLandingRoute(permissions: GranularPermissions | undefined | null): any {
  if (can(permissions, "dashboard", "view")) return "/(app)/dashboard";
  if (can(permissions, "orders", "view")) return "/(app)/orders";
  if (can(permissions, "customers", "view")) return "/(app)/customers";
  return "/(app)/products";
}

// What a member may do at the till beyond ringing up a sale. Stored under
// permissions.sales; the server checks the same rules in create_order.
// A max of null means no limit. Owners have no limits.
export type SalesRules = {
  price: boolean;
  discount_flat: boolean;
  discount_flat_max: number | null;
  discount_percent: boolean;
  discount_percent_max: number | null;
  // Returns of items that match no earlier sale (no receipt).
  return_no_receipt: boolean;
  return_no_receipt_max: number | null;
  return_no_receipt_percent: number | null;
  receive_payments: boolean;
  view_costs: boolean;
  cancel_today_only: boolean;
};

export const NO_SALES_LIMITS: SalesRules = {
  price: true,
  discount_flat: true,
  discount_flat_max: null,
  discount_percent: true,
  discount_percent_max: null,
  return_no_receipt: true,
  return_no_receipt_max: null,
  return_no_receipt_percent: null,
  receive_payments: true,
  view_costs: true,
  cancel_today_only: false,
};

function limit(value: unknown): number | null {
  const n = typeof value === "number" ? value : parseFloat(String(value ?? ""));
  return Number.isFinite(n) && n >= 0 ? n : null;
}

export function getSalesRules(permissions: GranularPermissions | undefined | null, isOwner: boolean): SalesRules {
  if (isOwner) return NO_SALES_LIMITS;
  const sales = permissions?.sales ?? {};
  return {
    price: sales.price === true,
    discount_flat: sales.discount_flat === true,
    discount_flat_max: limit(sales.discount_flat_max),
    discount_percent: sales.discount_percent === true,
    discount_percent_max: limit(sales.discount_percent_max),
    return_no_receipt: sales.return_no_receipt === true,
    return_no_receipt_max: limit(sales.return_no_receipt_max),
    return_no_receipt_percent: limit(sales.return_no_receipt_percent),
    // Taking udhaar payments used to come with "Orders → Edit".
    receive_payments: sales.receive_payments === true || permissions?.orders?.edit === true,
    view_costs: sales.view_costs === true,
    cancel_today_only: sales.cancel_today_only === true,
  };
}
