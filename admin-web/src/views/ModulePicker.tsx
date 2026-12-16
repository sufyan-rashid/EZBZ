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
  return (
    <div className="chips">
      {all.map((m) => {
        const on = value.includes(m.key);
        return (
          <button
            key={m.key}
            type="button"
            className={`chip${on ? " active" : ""}`}
            aria-pressed={on}
            onClick={() => onChange(on ? value.filter((k) => k !== m.key) : [...value, m.key])}
          >
            {on ? "✓ " : ""}
            {m.name} <span>{money(m.price)}</span>
          </button>
        );
      })}
    </div>
  );
}

// Module names for a list of keys, e.g. "Khata, Reports".
export function moduleNames(all: ModulePrice[], keys: string[] | null): string {
  if (!keys) return "All modules";
  return all
    .filter((m) => keys.includes(m.key))
    .map((m) => m.name)
    .join(", ");
}
