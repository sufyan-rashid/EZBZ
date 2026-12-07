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


// The Team screens show access as plain sentences instead of a
// View/Add/Edit/Delete grid. Each item switches a set of stored flags
// (feature → key). "needs" are turned on with it but not off.
type Flag = readonly [feature: string, key: string];
export type AccessLimit = { key: string; label: string; kind: "number" | "check" };
export type AccessItem = {
  key: string;
  label: string;
  hint?: string;
  grants: Flag[];
  needs?: Flag[];
  limits?: AccessLimit[];
};
export type AccessGroup = { title: string; items: AccessItem[] };

const SELL: Flag[] = [["orders", "view"], ["orders", "add"]];

export const ACCESS_GROUPS: AccessGroup[] = [
  {
    title: "Sales",
    items: [
      { key: "sell", label: "Make sales", hint: "Make bills and see past sales", grants: SELL },
      {
        key: "receive",
        label: "Take udhaar payments",
        hint: "Record money a customer pays later",
        grants: [["sales", "receive_payments"], ["orders", "edit"]],
        needs: [["customers", "view"]],
      },
      { key: "price", label: "Change an item's price on the bill", grants: [["sales", "price"]], needs: SELL },
      {
        key: "discount_flat",
        label: "Give a discount in rupees",
        grants: [["sales", "discount_flat"]],
        needs: SELL,
        limits: [{ key: "discount_flat_max", label: "Max Rs.", kind: "number" }],
      },
      {
        key: "discount_percent",
        label: "Give a percentage discount",
        grants: [["sales", "discount_percent"]],
        needs: SELL,
        limits: [{ key: "discount_percent_max", label: "Max %", kind: "number" }],
      },
      {
        key: "cancel",
        label: "Cancel a sale",
        hint: "Stock goes back and the money is returned",
        grants: [["orders", "delete"]],
        needs: [["orders", "view"]],
        limits: [{ key: "cancel_today_only", label: "Only today's sales", kind: "check" }],
      },
    ],
  },
  {
    title: "Customers",
    items: [
      { key: "customers_view", label: "See customers and their khata", grants: [["customers", "view"]] },
      {
        key: "customers_edit",
        label: "Add and edit customers",
        grants: [["customers", "add"], ["customers", "edit"]],
        needs: [["customers", "view"]],
      },
      { key: "customers_delete", label: "Delete customers", grants: [["customers", "delete"]], needs: [["customers", "view"]] },
    ],
  },
  {
    title: "Products and stock",
    items: [
      { key: "products_view", label: "See products", grants: [["products", "view"]] },
      {
        key: "products_edit",
        label: "Add and edit products and prices",
        grants: [["products", "add"], ["products", "edit"]],
        needs: [["products", "view"]],
      },
      { key: "products_delete", label: "Delete products", grants: [["products", "delete"]], needs: [["products", "view"]] },
      {
        key: "stock_count",
        label: "Count stock",
        hint: "Fix the stock number after counting the shelf",
        grants: [["inventory", "view"], ["inventory", "edit"]],
        needs: [["products", "view"]],
      },
      { key: "view_costs", label: "See cost prices and profit", grants: [["sales", "view_costs"]] },
    ],
  },
  {
    title: "Returns",
    items: [
      { key: "returns", label: "Take returns", grants: [["returns", "view"], ["returns", "add"]] },
      {
        key: "return_no_receipt",
        label: "Take returns without a receipt",
        hint: "Items not found in any earlier sale",
        grants: [["sales", "return_no_receipt"]],
        needs: [["returns", "view"], ["returns", "add"]],
        limits: [
          { key: "return_no_receipt_max", label: "Max Rs. per return", kind: "number" },
          { key: "return_no_receipt_percent", label: "Refund up to % of price", kind: "number" },
        ],
      },
    ],
  },
  {
    title: "Suppliers",
    items: [
      { key: "purchases_view", label: "See suppliers and stock bought", grants: [["purchases", "view"]] },
      {
        key: "purchases_add",
        label: "Record stock bought and pay suppliers",
        grants: [["purchases", "add"]],
        needs: [["purchases", "view"]],
      },
    ],
  },
  {
    title: "Money and reports",
    items: [
      { key: "dashboard", label: "See the dashboard", hint: "Today's sales and udhaar", grants: [["dashboard", "view"]] },
      { key: "reports", label: "See reports", hint: "Sales, profit and expenses by date", grants: [["reports", "view"]] },
      {
        key: "expenses",
        label: "Record expenses",
        grants: [["expenses", "view"], ["expenses", "add"], ["expenses", "edit"]],
      },
      { key: "expenses_delete", label: "Delete expenses", grants: [["expenses", "delete"]], needs: [["expenses", "view"]] },
    ],
  },
  {
    title: "Shop",
    items: [
      {
        key: "team",
        label: "Manage the team",
        hint: "Invite people, change their access, remove them",
        grants: [["team", "view"], ["team", "add"], ["team", "edit"], ["team", "delete"]],
      },
      { key: "settings", label: "Change business settings", grants: [["settings", "view"], ["settings", "edit"]] },
      { key: "data", label: "Import and export data", grants: [["data", "view"]] },
    ],
  },
];

const ALL_ITEMS = ACCESS_GROUPS.flatMap((g) => g.items);

export function isAccessOn(permissions: GranularPermissions, item: AccessItem): boolean {
  return item.grants.every(([f, k]) => permissions[f]?.[k] === true);
}

function setFlags(permissions: GranularPermissions, flags: Flag[], value: boolean): GranularPermissions {
  const next: GranularPermissions = { ...permissions };
  for (const [f, k] of flags) next[f] = { ...next[f], [k]: value };
  return next;
}

// Turning an item off also turns off anything that needs what it gave.
export function setAccess(permissions: GranularPermissions, item: AccessItem, on: boolean): GranularPermissions {
  if (on) return setFlags(permissions, [...(item.needs ?? []), ...item.grants], true);
  let next = setFlags(permissions, item.grants, false);
  const removed = new Set(item.grants.map(([f, k]) => `${f}.${k}`));
  for (const other of ALL_ITEMS) {
    if (other !== item && isAccessOn(next, other) && other.needs?.some(([f, k]) => removed.has(`${f}.${k}`))) {
      next = setAccess(next, other, false);
    }
  }
  return next;
}

function presetFrom(keys: string[]): GranularPermissions {
  let p: GranularPermissions = {};
  for (const item of ALL_ITEMS) if (keys.includes(item.key)) p = setAccess(p, item, true);
  return p;
}

export const ROLE_PRESETS: { label: string; description: string; permissions: GranularPermissions }[] = [
  {
    label: "Cashier",
    description: "Makes sales, adds customers, takes udhaar payments and returns. Can't see costs or reports.",
    permissions: presetFrom(["sell", "receive", "customers_view", "customers_edit", "products_view", "returns"]),
  },
  {
    label: "Manager",
    description: "Runs the shop day to day: sales, discounts, stock, suppliers, expenses and reports. Can't manage the team or settings.",
    permissions: presetFrom([
      "sell", "receive", "price", "discount_flat", "discount_percent", "cancel",
      "customers_view", "customers_edit", "products_view", "products_edit", "stock_count", "view_costs",
      "returns", "purchases_view", "purchases_add", "dashboard", "reports", "expenses",
    ]),
  },
];

// Older members may have only one of the two udhaar-payment flags; either
// one already lets them take payments (see getSalesRules), so show both.
export function normalizeAccess(permissions: GranularPermissions | undefined | null): GranularPermissions {
  const p = permissions ?? {};
  if (p.sales?.receive_payments === true || p.orders?.edit === true) {
    return { ...p, sales: { ...p.sales, receive_payments: true }, orders: { ...p.orders, edit: true } };
  }
  return p;
}

// Areas someone has any access to, for the team list.
export function accessAreas(permissions: GranularPermissions | undefined | null): string[] {
  const p = normalizeAccess(permissions);
  return ACCESS_GROUPS.filter((g) => g.items.some((i) => isAccessOn(p, i))).map((g) => g.title);
}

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
