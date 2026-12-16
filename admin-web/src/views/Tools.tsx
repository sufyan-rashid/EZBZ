import { useCallback, useEffect, useState, type FormEvent } from "react";
import { supabase } from "../lib/supabase";
import type { Announcement, Coupon, ModulePrice, PlanPreset } from "../lib/types";
import { fmtDate, money } from "../lib/format";
import { ModulePicker, moduleNames, modulesTotal, useModulePrices } from "./ModulePicker";

// Announcements to every business, coupon codes, module prices and packs.
export function Tools() {
  const prices = useModulePrices();
  return (
    <>
      <Announcements />
      <Coupons />
      <ModulePrices {...prices} />
      <Presets modules={prices.modules} />
    </>
  );
}

// The monthly price of each module. Changing a price here doesn't change
// what any shop already pays; set that on the shop's page.
function ModulePrices({ modules, error, reload }: { modules: ModulePrice[]; error: string; reload: () => Promise<void> }) {
  const [draft, setDraft] = useState<Record<string, string>>({});
  const [msg, setMsg] = useState("");

  async function save(m: ModulePrice) {
    const value = Number(draft[m.key] ?? m.price);
    if (!(value >= 0)) return setMsg("Price can't be negative.");
    const { error } = await supabase.rpc("admin_save_module_price", { p_key: m.key, p_name: m.name, p_price: value });
    if (error) return setMsg(error.message);
    setMsg(`${m.name}: ${money(value)} / month saved.`);
    setDraft((d) => {
      const next = { ...d };
      delete next[m.key];
      return next;
    });
    await reload();
  }

  return (
    <section className="card section">
      <h2>Module prices</h2>
      <p className="muted small">
        Monthly price of each part of the app. A shop pays for the modules you turn on for it. Changing a price here
        doesn't change what a shop already pays.
      </p>
      {error && <p className="error">{error}</p>}
      <ul className="list compact">
        {modules.map((m) => {
          const value = draft[m.key] ?? String(m.price);
          const changed = draft[m.key] !== undefined && Number(draft[m.key]) !== Number(m.price);
          return (
            <li key={m.key}>
              <div className="list-main static">
                <strong>{m.name}</strong>
                <span className="muted">{m.key}</span>
              </div>
              <input
                type="number"
                min="0"
                step="any"
                value={value}
                aria-label={`${m.name} price`}
                style={{ width: 110 }}
                onChange={(e) => setDraft((d) => ({ ...d, [m.key]: e.target.value }))}
              />
              <button className="btn small" disabled={!changed} onClick={() => save(m)}>Save</button>
            </li>
          );
        })}
      </ul>
      {msg && <p className="muted small">{msg}</p>}
    </section>
  );
}

function useList<T>(rpc: string) {
  const [items, setItems] = useState<T[]>([]);
  const [error, setError] = useState("");
  const load = useCallback(async () => {
    const { data, error } = await supabase.rpc(rpc);
    if (error) setError(error.message);
    else {
      setError("");
      setItems((data ?? []) as T[]);
    }
  }, [rpc]);
  useEffect(() => {
    load();
  }, [load]);
  return { items, error, load };
}

function Announcements() {
  const { items, error, load } = useList<Announcement>("admin_list_announcements");
  const [title, setTitle] = useState("");
  const [body, setBody] = useState("");
  const [until, setUntil] = useState("");
  const [msg, setMsg] = useState("");

  async function add(e: FormEvent) {
    e.preventDefault();
    const { error } = await supabase.rpc("admin_save_announcement", {
      p_id: null,
      p_title: title,
      p_body: body,
      p_active: true,
      p_expires_at: until ? `${until}T23:59:59+05:00` : null,
    });
    if (error) return setMsg(error.message);
    setTitle("");
    setBody("");
    setUntil("");
    setMsg("Posted. Every business sees it on their dashboard.");
    load();
  }

  async function toggle(a: Announcement) {
    await supabase.rpc("admin_save_announcement", {
      p_id: a.id, p_title: a.title, p_body: a.body, p_active: !a.active, p_expires_at: a.expires_at,
    });
    load();
  }

  async function remove(a: Announcement) {
    if (!window.confirm(`Delete "${a.title}"?`)) return;
    await supabase.rpc("admin_delete_announcement", { p_id: a.id });
    load();
  }

  return (
    <section className="card section">
      <h2>Announcements</h2>
      <p className="muted small">Shown at the top of every business's dashboard until it expires or you turn it off.</p>
      {error && <p className="error">{error}</p>}
      <form className="form-grid" onSubmit={add}>
        <label className="full">
          Title
          <input value={title} onChange={(e) => setTitle(e.target.value)} required placeholder="e.g. Naya feature: supplier khata" />
        </label>
        <label className="full">
          Message (optional)
          <input value={body} onChange={(e) => setBody(e.target.value)} />
        </label>
        <label>
          Show until (optional)
          <input type="date" value={until} onChange={(e) => setUntil(e.target.value)} />
        </label>
        <button className="btn primary">Post announcement</button>
        {msg && <p className="muted full">{msg}</p>}
      </form>
      <ul className="list compact" style={{ marginTop: 12 }}>
        {items.map((a) => (
          <li key={a.id}>
            <div className="list-main static">
              <strong>{a.title}</strong>
              <span className="muted">
                {a.active ? "Showing" : "Off"} · posted {fmtDate(a.created_at)}
                {a.expires_at ? ` · until ${fmtDate(a.expires_at)}` : ""}
              </span>
            </div>
            <button className="btn small" onClick={() => toggle(a)}>{a.active ? "Turn off" : "Turn on"}</button>
            <button className="btn small ghost" onClick={() => remove(a)}>Delete</button>
          </li>
        ))}
      </ul>
    </section>
  );
}

function Coupons() {
  const { items, error, load } = useList<Coupon>("admin_list_coupons");
  const [code, setCode] = useState("");
  const [kind, setKind] = useState<"percent" | "amount">("percent");
  const [value, setValue] = useState("");
  const [maxUses, setMaxUses] = useState("");
  const [until, setUntil] = useState("");
  const [msg, setMsg] = useState("");

  async function save(e: FormEvent) {
    e.preventDefault();
    const n = Number(value);
    if (!(n > 0)) return setMsg("Enter the discount.");
    const { error } = await supabase.rpc("admin_save_coupon", {
      p_code: code,
      p_percent_off: kind === "percent" ? n : null,
      p_amount_off: kind === "amount" ? n : null,
      p_max_uses: maxUses ? parseInt(maxUses, 10) : null,
      p_expires_at: until ? `${until}T23:59:59+05:00` : null,
      p_active: true,
      p_note: null,
    });
    if (error) return setMsg(error.message);
    setCode("");
    setValue("");
    setMaxUses("");
    setUntil("");
    setMsg("Saved. Use it in Record payment on a business.");
    load();
  }

  async function toggle(c: Coupon) {
    await supabase.rpc("admin_save_coupon", {
      p_code: c.code, p_percent_off: c.percent_off, p_amount_off: c.amount_off, p_max_uses: c.max_uses,
      p_expires_at: c.expires_at, p_active: !c.active, p_note: c.note,
    });
    load();
  }

  async function remove(c: Coupon) {
    if (!window.confirm(`Delete coupon ${c.code}?`)) return;
    await supabase.rpc("admin_delete_coupon", { p_code: c.code });
    load();
  }

  return (
    <section className="card section">
      <h2>Coupons</h2>
      <p className="muted small">A discount you give when recording a payment, e.g. FIRST50 for 50% off the first month.</p>
      {error && <p className="error">{error}</p>}
      <form className="form-grid" onSubmit={save}>
        <label>
          Code
          <input value={code} onChange={(e) => setCode(e.target.value.toUpperCase())} required placeholder="FIRST50" />
        </label>
        <label>
          Type
          <select value={kind} onChange={(e) => setKind(e.target.value as "percent" | "amount")}>
            <option value="percent">Percent off</option>
            <option value="amount">Rupees off</option>
          </select>
        </label>
        <label>
          {kind === "percent" ? "Percent" : "Rupees"}
          <input type="number" min="1" step="any" value={value} onChange={(e) => setValue(e.target.value)} required />
        </label>
        <label>
          Max uses (optional)
          <input type="number" min="1" step="1" value={maxUses} onChange={(e) => setMaxUses(e.target.value)} />
        </label>
        <label>
          Valid until (optional)
          <input type="date" value={until} onChange={(e) => setUntil(e.target.value)} />
        </label>
        <button className="btn primary">Save coupon</button>
        {msg && <p className="muted full">{msg}</p>}
      </form>
      <ul className="list compact" style={{ marginTop: 12 }}>
        {items.map((c) => (
          <li key={c.code}>
            <div className="list-main static">
              <strong>{c.code}</strong>
              <span className="muted">
                {c.percent_off ? `${c.percent_off}% off` : `${money(c.amount_off)} off`} · used {c.used_count}
                {c.max_uses ? ` of ${c.max_uses}` : ""}
                {c.expires_at ? ` · until ${fmtDate(c.expires_at)}` : ""} · {c.active ? "On" : "Off"}
              </span>
            </div>
            <button className="btn small" onClick={() => toggle(c)}>{c.active ? "Turn off" : "Turn on"}</button>
            <button className="btn small ghost" onClick={() => remove(c)}>Delete</button>
          </li>
        ))}
      </ul>
    </section>
  );
}

function Presets({ modules }: { modules: ModulePrice[] }) {
  const { items, error, load } = useList<PlanPreset>("admin_list_plan_presets");
  const [name, setName] = useState("");
  const [seats, setSeats] = useState("2");
  const [price, setPrice] = useState("");
  const [chosen, setChosen] = useState<string[]>([]);
  const [msg, setMsg] = useState("");
  const suggested = modulesTotal(modules, chosen);

  async function save(e: FormEvent) {
    e.preventDefault();
    if (chosen.length === 0) return setMsg("Choose at least one module.");
    const { error } = await supabase.rpc("admin_save_plan_preset", {
      p_id: null, p_name: name, p_seats: parseInt(seats, 10), p_price: Number(price), p_modules: chosen,
    });
    if (error) return setMsg(error.message);
    setName("");
    setPrice("");
    setChosen([]);
    setMsg("Saved. It appears as a quick button on each shop's page.");
    load();
  }

  async function remove(p: PlanPreset) {
    await supabase.rpc("admin_delete_plan_preset", { p_id: p.id });
    load();
  }

  return (
    <section className="card section">
      <h2>Packs</h2>
      <p className="muted small">Ready-made sets of modules, seats and price. Pick one on a shop's page in one click; you can still change anything by hand.</p>
      {error && <p className="error">{error}</p>}
      <form className="form-grid" onSubmit={save}>
        <label>
          Name
          <input value={name} onChange={(e) => setName(e.target.value)} required placeholder="Small shop" />
        </label>
        <label>
          Seats
          <input type="number" min="1" step="1" value={seats} onChange={(e) => setSeats(e.target.value)} required />
        </label>
        <div className="full">
          <span className="muted small">Modules</span>
          <ModulePicker all={modules} value={chosen} onChange={setChosen} />
        </div>
        <label>
          Price / month (Rs)
          <input type="number" min="0" step="any" value={price} onChange={(e) => setPrice(e.target.value)} required />
          {chosen.length > 0 && (
            <span className="muted small">
              Modules add up to {money(suggested)}.{" "}
              <button type="button" className="btn small ghost" onClick={() => setPrice(String(suggested))}>Use this</button>
            </span>
          )}
        </label>
        <button className="btn primary">Save pack</button>
        {msg && <p className="muted full">{msg}</p>}
      </form>
      <ul className="list compact" style={{ marginTop: 12 }}>
        {items.map((p) => (
          <li key={p.id}>
            <div className="list-main static">
              <strong>{p.name}</strong>
              <span className="muted">{p.seats} seats · {money(p.price)} / month · {moduleNames(modules, p.modules)}</span>
            </div>
            <button className="btn small ghost" onClick={() => remove(p)}>Delete</button>
          </li>
        ))}
      </ul>
    </section>
  );
}
