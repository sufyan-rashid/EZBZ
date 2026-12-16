// Parts of the app a shop pays for. The platform admin turns them on from
// the admin panel (subscriptions.modules); a shop can't change them itself.
// No list means every module, which is how trials and older shops work.
export type ModuleKey = "invoice" | "sales" | "khata" | "stock" | "purchases" | "expiry" | "expenses" | "reports";

export function hasModule(modules: string[] | null | undefined, key: ModuleKey): boolean {
  return !modules || modules.includes(key);
}

// Which modules a permission feature needs (any one of them). Same rule as
// module_allows on the server. Features not listed are in every plan.
const FEATURE_MODULES: Record<string, ModuleKey[]> = {
  // Khata keeps udhaar as orders, so khata alone can read them.
  orders: ["sales", "invoice", "khata"],
  returns: ["sales"],
  products: ["sales", "stock", "purchases"],
  inventory: ["stock"],
  purchases: ["purchases"],
  customers: ["khata"],
  expenses: ["expenses"],
  reports: ["reports"],
};

// True when a permission feature is part of the plan.
export function featureAllowed(feature: string, has: (key: ModuleKey) => boolean): boolean {
  const needs = FEATURE_MODULES[feature];
  return !needs || needs.some(has);
}

// The same permissions with every feature outside the plan taken away.
export function maskPermissions<T extends Record<string, unknown>>(permissions: T, modules: string[] | null | undefined): T {
  if (!modules) return permissions;
  const out: Record<string, unknown> = { ...permissions };
  for (const [feature, needs] of Object.entries(FEATURE_MODULES)) {
    if (!needs.some((m) => modules.includes(m))) delete out[feature];
  }
  return out as T;
}

// What each module gives, in plain words, for the My plan screen.
export const MODULE_INFO: Record<ModuleKey, string> = {
  invoice: "Type a bill by hand with any names and prices, then share it.",
  sales: "Sell your products quickly, with barcodes and receipts.",
  khata: "Customers, udhaar and payment reminders.",
  stock: "Count stock and see what is running low.",
  purchases: "Stock you buy and what you owe each supplier.",
  expiry: "Medicine batches with expiry date alerts.",
  expenses: "Shop expenses like rent and bills.",
  reports: "Sales, profit and daily or monthly reports.",
};
