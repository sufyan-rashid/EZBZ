import { useEffect, useState } from "react";
import { supabase } from "../lib/supabase";
import type { ModulePrice } from "../lib/types";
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

// Monthly total of the chosen modules.
export function modulesTotal(all: ModulePrice[], chosen: string[]): number {
  return all.filter((m) => chosen.includes(m.key)).reduce((sum, m) => sum + Number(m.price), 0);
}

// Tick boxes for each module, with its price.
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
  return (
    <>
      <div className="chips">
        {all.map((m) => {
          const on = value.includes(m.key);
          return (
            <button
              key={m.key}
              type="button"
              className={`chip${on ? " active" : ""}`}
              aria-pressed={on}
              onClick={() => onChange(toggleModule(value, m.key))}
            >
              {on ? "✓ " : ""}
              {m.name} <span>{money(m.price)}</span>
            </button>
          );
        })}
      </div>
      {warnings.map((w) => (
        <p key={w} className="muted small">⚠ {w}</p>
      ))}
    </>
  );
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
