import { useCallback, useEffect, useState, type FormEvent } from "react";
import { supabase } from "../lib/supabase";
import type { Announcement, Coupon, ModulePrice, PlanPreset } from "../lib/types";
import { fmtDate, money } from "../lib/format";
import { MODULE_INFO, ModulePicker, moduleNames, modulesTotal, useModulePrices } from "./ModulePicker";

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

// Module prices and the ready-made packs built from them.
export function Plans() {
  const prices = useModulePrices();
  return (
    <>
      <Packs modules={prices.modules} />
      <ModulePrices {...prices} />
    </>
  );
}

// The monthly price of each module. Changing a price here doesn't change
// what any shop already pays; set that on the shop's page.
function ModulePrices({ modules, error, reload }: { modules: ModulePrice[]; error: string; reload: () => Promise<void> }) {
  const [draft, setDraft] = useState<Record<string, string>>({});
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);

  async function save(m: ModulePrice) {
    const value = Number(draft[m.key] ?? m.price);
    if (!(value >= 0)) return setMsg({ ok: false, text: "Price can't be negative" });
    const { error } = await supabase.rpc("admin_save_module_price", { p_key: m.key, p_name: m.name, p_price: value });
    if (error) return setMsg({ ok: false, text: error.message });
    setMsg({ ok: true, text: `${m.name} is now ${money(value)} a month` });
    setDraft((d) => {
      const next = { ...d };
      delete next[m.key];
      return next;
    });
    await reload();
  }

  return (
    <section className="card">
      <div className="card-head">
        <div>
          <h2>Module prices</h2>
          <p className="hint">
            The price of each part of the app, per month. Changing one here doesn't change what a shop already pays.
          </p>
        </div>
      </div>
      {error && <p className="error">{error}</p>}
      <ul className="rows">
        {modules.map((m) => {
          const value = draft[m.key] ?? String(m.price);
          const changed = draft[m.key] !== undefined && Number(draft[m.key]) !== Number(m.price);
          return (
            <li key={m.key}>
              <div className="row-main">
                <span>{m.name}</span>
                <span className="muted small">{MODULE_INFO[m.key] ?? m.key}</span>
              </div>
              <label className="inline-input">
                <span className="muted small">Rs</span>
                <input
                  type="number"
                  min="0"
                  step="any"
                  value={value}
                  aria-label={`${m.name} price`}
                  onChange={(e) => setDraft((d) => ({ ...d, [m.key]: e.target.value }))}
                />
              </label>
              <button className="btn sm" disabled={!changed} onClick={() => save(m)}>
                Save
              </button>
            </li>
          );
        })}
      </ul>
      {msg && <p className={msg.ok ? "success" : "error"}>{msg.text}</p>}
    </section>
  );
}

// Ready-made sets of modules, users and price, picked on a shop's page.
function Packs({ modules }: { modules: ModulePrice[] }) {
  const { items, error, load } = useList<PlanPreset>("admin_list_plan_presets");
  const [editing, setEditing] = useState<PlanPreset | "new" | null>(null);
  const [name, setName] = useState("");
  const [seats, setSeats] = useState("2");
  const [price, setPrice] = useState("");
  const [chosen, setChosen] = useState<string[]>([]);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const suggested = modulesTotal(modules, chosen);

  function open(p: PlanPreset | "new") {
    setEditing(p);
    setMsg(null);
    setName(p === "new" ? "" : p.name);
    setSeats(p === "new" ? "2" : String(p.seats));
    setPrice(p === "new" ? "" : String(p.price));
    setChosen(p === "new" ? [] : (p.modules ?? []));
  }

  async function save(e: FormEvent) {
    e.preventDefault();
    if (chosen.length === 0) return setMsg({ ok: false, text: "Choose at least one module" });
    const { error } = await supabase.rpc("admin_save_plan_preset", {
      p_id: editing && editing !== "new" ? editing.id : null,
      p_name: name,
      p_seats: parseInt(seats, 10),
      p_price: Number(price),
      p_modules: chosen,
    });
    if (error) return setMsg({ ok: false, text: error.message });
    setEditing(null);
    setMsg({ ok: true, text: "Pack saved. It shows on every shop's Change plan" });
    load();
  }

  async function remove(p: PlanPreset) {
    if (!window.confirm(`Delete the ${p.name} pack? Shops already on it keep their plan.`)) return;
    await supabase.rpc("admin_delete_plan_preset", { p_id: p.id });
    load();
  }

  return (
    <section className="card">
      <div className="card-head">
        <div>
          <h2>Packs</h2>
          <p className="hint">Ready-made plans. On a shop's page, Change plan starts from one of these in one click.</p>
        </div>
        {!editing && (
          <button className="btn primary sm" onClick={() => open("new")}>
            New pack
          </button>
        )}
      </div>
      {error && <p className="error">{error}</p>}

      {editing && (
        <form className="steps inset" onSubmit={save}>
          <div className="form-grid">
            <label>
              Name
              <input value={name} onChange={(e) => setName(e.target.value)} required placeholder="Small shop" />
            </label>
            <label>
              Users allowed
              <input type="number" min="1" step="1" value={seats} onChange={(e) => setSeats(e.target.value)} required />
            </label>
          </div>
          <div className="step">
            <div className="step-head">
              <span>Modules</span>
            </div>
            <ModulePicker all={modules} value={chosen} onChange={setChosen} />
          </div>
          <div className="form-grid">
            <label>
              Price each month (Rs)
              <input type="number" min="0" step="any" value={price} onChange={(e) => setPrice(e.target.value)} required />
              <span className="hint">
                Modules add up to {money(suggested)}
                {chosen.length > 0 && Number(price) !== suggested && (
                  <>
                    {" · "}
                    <button type="button" className="text-btn" onClick={() => setPrice(String(suggested))}>
                      Use this
                    </button>
                  </>
                )}
              </span>
            </label>
          </div>
          {msg && !msg.ok && <p className="error">{msg.text}</p>}
          <div className="row-actions">
            <button className="btn primary">{editing === "new" ? "Add pack" : "Save pack"}</button>
            <button type="button" className="btn ghost" onClick={() => setEditing(null)}>
              Cancel
            </button>
          </div>
        </form>
      )}

      <ul className="pack-list">
        {items.map((p) => (
          <li key={p.id}>
            <div className="row-main">
              <span>{p.name}</span>
              <span className="muted small">{moduleNames(modules, p.modules)}</span>
            </div>
            <div className="pack-figs">
              <span className="fig">{money(p.price)}</span>
              <span className="muted small">
                {p.seats} {p.seats === 1 ? "user" : "users"}
              </span>
            </div>
            <div className="row-actions">
              <button className="btn sm" onClick={() => open(p)}>
                Edit
              </button>
              <button className="btn sm ghost" onClick={() => remove(p)}>
                Delete
              </button>
            </div>
          </li>
        ))}
        {items.length === 0 && !editing && <li className="muted">No packs yet</li>}
      </ul>
      {msg && msg.ok && <p className="success">{msg.text}</p>}
    </section>
  );
}

export function Announcements() {
  const { items, error, load } = useList<Announcement>("admin_list_announcements");
  const [title, setTitle] = useState("");
  const [body, setBody] = useState("");
  const [until, setUntil] = useState("");
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);

  async function add(e: FormEvent) {
    e.preventDefault();
    const { error } = await supabase.rpc("admin_save_announcement", {
      p_id: null,
      p_title: title,
      p_body: body,
      p_active: true,
      p_expires_at: until ? `${until}T23:59:59+05:00` : null,
    });
    if (error) return setMsg({ ok: false, text: error.message });
    setTitle("");
    setBody("");
    setUntil("");
    setMsg({ ok: true, text: "Posted. Every business sees it on their dashboard" });
    load();
  }

  async function toggle(a: Announcement) {
    await supabase.rpc("admin_save_announcement", {
      p_id: a.id,
      p_title: a.title,
      p_body: a.body,
      p_active: !a.active,
      p_expires_at: a.expires_at,
    });
    load();
  }

  async function remove(a: Announcement) {
    if (!window.confirm(`Delete "${a.title}"?`)) return;
    await supabase.rpc("admin_delete_announcement", { p_id: a.id });
    load();
  }

  return (
    <>
      <section className="card">
        <div className="card-head">
          <div>
            <h2>New announcement</h2>
            <p className="hint">Shown at the top of every business's dashboard until it ends or you turn it off.</p>
          </div>
        </div>
        <form className="form-grid" onSubmit={add}>
          <label className="full">
            Title
            <input value={title} onChange={(e) => setTitle(e.target.value)} required placeholder="Naya feature: supplier khata" />
          </label>
          <label className="full">
            Message
            <input value={body} onChange={(e) => setBody(e.target.value)} placeholder="Optional" />
          </label>
          <label>
            Show until
            <input type="date" value={until} onChange={(e) => setUntil(e.target.value)} />
          </label>
          <div className="form-end">
            <button className="btn primary">Post</button>
          </div>
          {msg && <p className={`${msg.ok ? "success" : "error"} full`}>{msg.text}</p>}
        </form>
      </section>
      <section className="card">
        <h2>Posted</h2>
        {error && <p className="error">{error}</p>}
        <ul className="rows">
          {items.map((a) => (
            <li key={a.id}>
              <div className="row-main">
                <span>{a.title}</span>
                <span className="muted small">
                  Posted {fmtDate(a.created_at)}
                  {a.expires_at ? ` · until ${fmtDate(a.expires_at)}` : ""}
                </span>
              </div>
              <span className={`status ${a.active ? "active" : "cancelled"}`}>{a.active ? "Showing" : "Off"}</span>
              <div className="row-actions">
                <button className="btn sm" onClick={() => toggle(a)}>
                  {a.active ? "Turn off" : "Turn on"}
                </button>
                <button className="btn sm ghost" onClick={() => remove(a)}>
                  Delete
                </button>
              </div>
            </li>
          ))}
          {items.length === 0 && <li className="muted">Nothing posted yet</li>}
        </ul>
      </section>
    </>
  );
}

export function Coupons() {
  const { items, error, load } = useList<Coupon>("admin_list_coupons");
  const [code, setCode] = useState("");
  const [kind, setKind] = useState<"percent" | "amount">("percent");
  const [value, setValue] = useState("");
  const [maxUses, setMaxUses] = useState("");
  const [until, setUntil] = useState("");
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);

  async function save(e: FormEvent) {
    e.preventDefault();
    const n = Number(value);
    if (!(n > 0)) return setMsg({ ok: false, text: "Enter the discount" });
    const { error } = await supabase.rpc("admin_save_coupon", {
      p_code: code,
      p_percent_off: kind === "percent" ? n : null,
      p_amount_off: kind === "amount" ? n : null,
      p_max_uses: maxUses ? parseInt(maxUses, 10) : null,
      p_expires_at: until ? `${until}T23:59:59+05:00` : null,
      p_active: true,
      p_note: null,
    });
    if (error) return setMsg({ ok: false, text: error.message });
    setCode("");
    setValue("");
    setMaxUses("");
    setUntil("");
    setMsg({ ok: true, text: "Saved. Use it in Record a payment on a business" });
    load();
  }

  async function toggle(c: Coupon) {
    await supabase.rpc("admin_save_coupon", {
      p_code: c.code,
      p_percent_off: c.percent_off,
      p_amount_off: c.amount_off,
      p_max_uses: c.max_uses,
      p_expires_at: c.expires_at,
      p_active: !c.active,
      p_note: c.note,
    });
    load();
  }

  async function remove(c: Coupon) {
    if (!window.confirm(`Delete coupon ${c.code}?`)) return;
    await supabase.rpc("admin_delete_coupon", { p_code: c.code });
    load();
  }

  return (
    <>
      <section className="card">
        <div className="card-head">
          <div>
            <h2>New coupon</h2>
            <p className="hint">A discount you give when recording a payment, like FIRST50 for 50% off the first month.</p>
          </div>
        </div>
        <form className="form-grid three" onSubmit={save}>
          <label>
            Code
            <input value={code} onChange={(e) => setCode(e.target.value.toUpperCase())} required placeholder="FIRST50" />
          </label>
          <label>
            Discount type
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
            Max uses
            <input type="number" min="1" step="1" value={maxUses} onChange={(e) => setMaxUses(e.target.value)} placeholder="No limit" />
          </label>
          <label>
            Valid until
            <input type="date" value={until} onChange={(e) => setUntil(e.target.value)} />
          </label>
          <div className="form-end">
            <button className="btn primary">Save coupon</button>
          </div>
          {msg && <p className={`${msg.ok ? "success" : "error"} full`}>{msg.text}</p>}
        </form>
      </section>
      <section className="card">
        <h2>Coupons</h2>
        {error && <p className="error">{error}</p>}
        <ul className="rows">
          {items.map((c) => (
            <li key={c.code}>
              <div className="row-main">
                <span className="fig">{c.code}</span>
                <span className="muted small">
                  {c.percent_off ? `${c.percent_off}% off` : `${money(c.amount_off)} off`} · used {c.used_count}
                  {c.max_uses ? ` of ${c.max_uses}` : ""}
                  {c.expires_at ? ` · until ${fmtDate(c.expires_at)}` : ""}
                </span>
              </div>
              <span className={`status ${c.active ? "active" : "cancelled"}`}>{c.active ? "On" : "Off"}</span>
              <div className="row-actions">
                <button className="btn sm" onClick={() => toggle(c)}>
                  {c.active ? "Turn off" : "Turn on"}
                </button>
                <button className="btn sm ghost" onClick={() => remove(c)}>
                  Delete
                </button>
              </div>
            </li>
          ))}
          {items.length === 0 && <li className="muted">No coupons yet</li>}
        </ul>
      </section>
    </>
  );
}
