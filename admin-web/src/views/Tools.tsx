import { useCallback, useEffect, useState, type FormEvent } from "react";
import { supabase } from "../lib/supabase";
import type { Announcement, Coupon, PlanPreset } from "../lib/types";
import { fmtDate, money } from "../lib/format";

// Announcements to every business, coupon codes and quick plan presets.
export function Tools() {
  return (
    <>
      <Announcements />
      <Coupons />
      <Presets />
    </>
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

function Presets() {
  const { items, error, load } = useList<PlanPreset>("admin_list_plan_presets");
  const [name, setName] = useState("");
  const [seats, setSeats] = useState("2");
  const [price, setPrice] = useState("");
  const [msg, setMsg] = useState("");

  async function save(e: FormEvent) {
    e.preventDefault();
    const { error } = await supabase.rpc("admin_save_plan_preset", {
      p_id: null, p_name: name, p_seats: parseInt(seats, 10), p_price: Number(price),
    });
    if (error) return setMsg(error.message);
    setName("");
    setPrice("");
    setMsg("Saved. It appears as a quick button when editing a subscription.");
    load();
  }

  async function remove(p: PlanPreset) {
    await supabase.rpc("admin_delete_plan_preset", { p_id: p.id });
    load();
  }

  return (
    <section className="card section">
      <h2>Plan presets</h2>
      <p className="muted small">One-click seat and price combinations. You can still type any price by hand.</p>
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
        <label>
          Price / month (Rs)
          <input type="number" min="0" step="any" value={price} onChange={(e) => setPrice(e.target.value)} required />
        </label>
        <button className="btn primary">Save preset</button>
        {msg && <p className="muted full">{msg}</p>}
      </form>
      <ul className="list compact" style={{ marginTop: 12 }}>
        {items.map((p) => (
          <li key={p.id}>
            <div className="list-main static">
              <strong>{p.name}</strong>
              <span className="muted">{p.seats} seats · {money(p.price)} / month</span>
            </div>
            <button className="btn small ghost" onClick={() => remove(p)}>Delete</button>
          </li>
        ))}
      </ul>
    </section>
  );
}
