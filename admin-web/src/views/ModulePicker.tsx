import { useEffect, useState } from "react";
import { supabase } from "../lib/supabase";
import type { ModulePrice, PlanPreset } from "../lib/types";
import { money } from "../lib/format";

// The module list with prices, loaded once per screen.
export function useModulePrices() {
  const [modules, setModules] = useState<ModulePrice[]>([]);
  const [error, setError] = useState("");
  const load = async () => {
    const { data, error } = await supabase.rpc("admin_list_module_prices");
    if (error) setError(error.message);
    else {
      setError("");
      setModules((data ?? []) as ModulePrice[]);
    }
  };
  useEffect(() => {
    load();
  }, []);
  return { modules, error, reload: load };
}

// What each module gives the shop, in the same words as the app's My plan.
export const MODULE_INFO: Record<string, string> = {
  invoice: "Type a bill by hand with any names and prices, then share it",
  sales: "Sell products quickly, with barcodes and receipts",
  khata: "Customers, udhaar and payment reminders",
  stock: "Count stock and see what is running low",
  purchases: "Stock bought, and what the shop owes each supplier",
  expiry: "Medicine batches with expiry date alerts",
  expenses: "Shop expenses like rent and bills",
  reports: "Sales, profit and daily or monthly reports",
};

// Monthly total of the chosen modules.
export function modulesTotal(all: ModulePrice[], chosen: string[]): number {
  return all.filter((m) => chosen.includes(m.key)).reduce((sum, m) => sum + Number(m.price), 0);
}

// Modules that only work with another one. Expiry keeps batches of stock.
const NEEDS: Record<string, string> = { expiry: "stock" };

// Turn a module on or off, keeping the ones it needs (or that need it) in step.
export function toggleModule(value: string[], key: string): string[] {
  if (value.includes(key)) {
    const dependants = Object.keys(NEEDS).filter((k) => NEEDS[k] === key);
    return value.filter((k) => k !== key && !dependants.includes(k));
  }
  const next = [...value, key];
  const need = NEEDS[key];
  return need && !next.includes(need) ? [...next, need] : next;
}

// Combinations that work but leave a part of the app with nothing to do.
export function moduleWarnings(value: string[]): string[] {
  const has = (k: string) => value.includes(k);
  const sells = has("sales") || has("invoice");
  const out: string[] = [];
  if (has("reports") && !sells) out.push("Reports count sales and bills. Without Shop sales or Bills they stay empty.");
  if (has("stock") && !has("sales") && !has("purchases"))
    out.push("Stock only changes by counting. Add Shop sales or Purchases so it goes down and up by itself.");
  if (has("invoice") && !has("khata")) out.push("Without Khata, bills must be paid in full.");
  if (has("sales") && !has("khata")) out.push("Without Khata, sales must be paid in full (no udhaar).");
  return out;
}

// Module names for a list of keys, e.g. "Khata, Reports".
export function moduleNames(all: ModulePrice[], keys: string[] | null): string {
  if (!keys) return "All modules";
  return all
    .filter((m) => keys.includes(m.key))
    .map((m) => m.name)
    .join(", ");
}

// The pack whose modules are exactly this list, if any.
export function matchingPack(packs: PlanPreset[], keys: string[] | null): PlanPreset | undefined {
  if (!keys) return undefined;
  return packs.find((p) => p.modules && p.modules.length === keys.length && p.modules.every((k) => keys.includes(k)));
}

// One row per module: tick box, what it does, what it needs, its price.
export function ModulePicker({
  all,
  value,
  onChange,
}: {
  all: ModulePrice[];
  value: string[];
  onChange: (next: string[]) => void;
}) {
  const warnings = moduleWarnings(value);
  const byKey = Object.fromEntries(all.map((m) => [m.key, m.name]));
  return (
    <>
      <ul className="mod-list">
        {all.map((m) => {
          const on = value.includes(m.key);
          const need = NEEDS[m.key];
          return (
            <li key={m.key}>
              <label className={`mod${on ? " on" : ""}`}>
                <input type="checkbox" checked={on} onChange={() => onChange(toggleModule(value, m.key))} />
                <span className="mod-text">
                  <span className="mod-name">{m.name}</span>
                  <span className="mod-desc">
                    {MODULE_INFO[m.key] ?? m.key}
                    {need && <> · needs {byKey[need] ?? need}</>}
                  </span>
                </span>
                <span className="mod-price fig">{money(m.price)}</span>
              </label>
            </li>
          );
        })}
      </ul>
      {warnings.length > 0 && (
        <ul className="notes">
          {warnings.map((w) => (
            <li key={w}>{w}</li>
          ))}
        </ul>
      )}
    </>
  );
}

// Ready-made packs as cards. Picking one fills modules, users and price.
export function PackPicker({
  packs,
  all,
  selected,
  onPick,
}: {
  packs: PlanPreset[];
  all: ModulePrice[];
  selected?: string;
  onPick: (p: PlanPreset) => void;
}) {
  if (packs.length === 0) return null;
  return (
    <div className="packs">
      {packs.map((p) => (
        <button
          key={p.id}
          type="button"
          className={`pack${selected === p.id ? " on" : ""}`}
          aria-pressed={selected === p.id}
          onClick={() => onPick(p)}
        >
          <span className="pack-top">
            <span className="pack-name">{p.name}</span>
            <span className="fig">{money(p.price)}</span>
          </span>
          <span className="pack-meta">
            {p.seats} {p.seats === 1 ? "user" : "users"} · {moduleNames(all, p.modules)}
          </span>
        </button>
      ))}
    </div>
  );
}

// The plan written out like a bill: each module with its price, then what
// the modules add up to and what the shop actually pays.
export function PlanSlip({
  all,
  keys,
  price,
  seats,
}: {
  all: ModulePrice[];
  keys: string[];
  price: number;
  seats: number;
}) {
  const chosen = all.filter((m) => keys.includes(m.key));
  return (
    <div className="slip">
      <ul className="slip-lines">
        {chosen.map((m) => (
          <li key={m.key}>
            <span>{m.name}</span>
            <span className="fig">{money(m.price)}</span>
          </li>
        ))}
        {chosen.length === 0 && <li className="muted">No modules</li>}
      </ul>
      <div className="slip-sum">
        <span>Modules add up to</span>
        <span className="fig">{money(modulesTotal(all, keys))}</span>
      </div>
      <div className="slip-total">
        <span>They pay each month</span>
        <span className="fig">{money(price)}</span>
      </div>
      <div className="slip-sum">
        <span>Users allowed</span>
        <span className="fig">{seats}</span>
      </div>
    </div>
  );
}
