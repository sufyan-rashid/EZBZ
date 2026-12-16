import { useEffect, useState, type FormEvent, type ReactNode } from "react";
import { supabase } from "../lib/supabase";
import type { BusinessDetail, BusinessRow, Coupon, PaymentRow, PlanPreset, UserRow } from "../lib/types";
import { openReceipt } from "../lib/receipt";
import { addMonths, effectiveStatus, fmtDate, money, relDays, whatsappLink } from "../lib/format";
import { StatusBadge } from "./StatusBadge";
import { DangerZone } from "./DangerZone";
import { ModulePicker, moduleNames, modulesTotal, useModulePrices } from "./ModulePicker";

const MONTH_OPTIONS = [1, 3, 6, 12];
const METHODS = ["JazzCash", "EasyPaisa", "Bank transfer", "Cash", "Other"];
const EDIT_STATUSES = ["trial", "active", "expired", "suspended", "cancelled"];

type Props = {
  row: BusinessRow;
  payments: PaymentRow[];
  team: UserRow[];
  onOpenUser: (userId: string) => void;
  onClose: () => void;
  onSaved: () => Promise<void> | void;
};

export function BusinessDrawer({ row, payments, team, onOpenUser, onClose, onSaved }: Props) {
  const status = effectiveStatus(row.status, row.expiry_date);
  const hasSubscription = row.status !== null;

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);

  const wa = whatsappLink(row.business_phone, `Assalam o Alaikum! EZBZ team se (${row.business_name}).`);

  return (
    <div className="overlay" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <aside className="drawer" role="dialog" aria-label={row.business_name}>
        <div className="drawer-head">
          <div>
            <h1>{row.business_name}</h1>
            <StatusBadge status={status} />
          </div>
          <button className="btn ghost" onClick={onClose} aria-label="Close">✕</button>
        </div>

        <dl className="facts">
          <Fact label="Owner" value={row.owner_name ?? "—"} sub={row.owner_email ?? undefined} />
          <Fact
            label="Business phone"
            value={row.business_phone ?? "—"}
            extra={wa && <a className="btn small whatsapp" href={wa} target="_blank" rel="noreferrer">WhatsApp</a>}
          />
          <Fact label="Category" value={row.category ?? "—"} />
          <Fact label="Joined" value={fmtDate(row.created_at)} sub={relDays(row.created_at)} />
          <Fact label="Expires" value={fmtDate(row.expiry_date)} sub={relDays(row.expiry_date)} />
          <Fact label="Price / month" value={money(row.amount)} />
          <Fact label="Users" value={`${row.member_count} of ${row.max_users ?? "—"}`} />
          <Fact label="Orders" value={`${row.order_count} total`} sub={`${row.orders_last_30d} in last 30 days`} />
          <Fact label="Last sale" value={fmtDate(row.last_order_at)} sub={relDays(row.last_order_at)} />
          <Fact label="Total paid" value={money(row.total_paid)} />
        </dl>

        <Inside businessId={row.business_id} />

        {hasSubscription && <QuickActions row={row} onSaved={onSaved} />}
        {hasSubscription && <Modules row={row} onSaved={onSaved} />}

        {hasSubscription ? (
          <>
            <RecordPayment row={row} onSaved={onSaved} />
            <ManualEdit row={row} onSaved={onSaved} />
          </>
        ) : (
          <p className="error">This business has no subscription record, so it can't be renewed here.</p>
        )}

        <section className="drawer-section">
          <h2>Team ({team.length})</h2>
          {team.length === 0 ? (
            <p className="muted">No one is linked to this business.</p>
          ) : (
            <ul className="list compact">
              {team.map((u) => {
                const membership = u.businesses.find((b) => b.business_id === row.business_id);
                return (
                  <li key={u.user_id}>
                    <button className="list-main" onClick={() => onOpenUser(u.user_id)}>
                      <strong>{u.full_name || u.email}</strong>
                      <span className="muted">
                        {membership?.role ?? "—"} · {u.email}
                        {u.businesses.length > 1 ? ` · in ${u.businesses.length} businesses` : ""}
                      </span>
                    </button>
                  </li>
                );
              })}
            </ul>
          )}
        </section>

        <section className="drawer-section">
          <h2>Payments</h2>
          {payments.length === 0 ? (
            <p className="muted">No payments recorded.</p>
          ) : (
            <ul className="list compact">
              {payments.map((p) => (
                <li key={p.id}>
                  <div className="list-main static">
                    <strong>{money(p.amount)}</strong>
                    <span className="muted">
                      {fmtDate(p.created_at)} · {p.months} mo · {p.method ?? "—"}
                      {p.reference ? ` · ${p.reference}` : ""}
                    </span>
                  </div>
                  <span className="muted small">until {fmtDate(p.new_expiry_date)}</span>
                  <button className="btn small ghost" onClick={() => openReceipt(p, row)}>Receipt</button>
                </li>
              ))}
            </ul>
          )}
        </section>

        <DangerZone
          title="Delete business"
          confirmText={row.business_name}
          buttonLabel="Delete this business"
          description={`Removes ${row.business_name} and everything in it: products, sales, customers, udhaar, expenses, returns, payments and its subscription. The people in it stay as users. This can't be undone.`}
          onConfirm={async () => {
            const { error } = await supabase.rpc("admin_delete_business", { p_business_id: row.business_id });
            if (error) throw new Error(error.message);
            onClose();
            await onSaved();
          }}
        />
      </aside>
    </div>
  );
}

// What's inside the business: stock, customers, sales and the latest orders.
function Inside({ businessId }: { businessId: string }) {
  const [d, setD] = useState<BusinessDetail | null>(null);
  useEffect(() => {
    supabase.rpc("admin_business_detail", { p_business_id: businessId }).then(({ data }) => setD(data as BusinessDetail));
  }, [businessId]);
  if (!d) return null;
  return (
    <details className="drawer-section" open>
      <summary>Inside the business</summary>
      <dl className="facts">
        <Fact label="Products" value={String(d.products)} sub={`${d.low_stock} low on stock`} />
        <Fact label="Customers" value={String(d.customers)} sub={`${money(d.receivables)} udhaar`} />
        <Fact label="Sales, 30 days" value={money(d.sales_30d)} sub={`${money(d.sales_all)} all time`} />
        <Fact label="Returns, 30 days" value={money(d.returns_30d)} />
        <Fact label="Expenses, 30 days" value={money(d.expenses_30d)} />
        <Fact label="Purchases, 30 days" value={money(d.purchases_30d)} sub={`${d.suppliers} suppliers`} />
      </dl>
      {d.recent_orders.length > 0 && (
        <ul className="list compact">
          {d.recent_orders.map((o) => (
            <li key={o.order_number + o.created_at}>
              <div className="list-main static">
                <strong>{o.order_number} · {money(o.total)}</strong>
                <span className="muted">{o.customer ?? "Walk-in"} · {fmtDate(o.created_at)}{o.status !== "completed" ? ` · ${o.status}` : ""}</span>
              </div>
            </li>
          ))}
        </ul>
      )}
    </details>
  );
}

// One-click changes: a week more trial, or pausing the business.
function QuickActions({ row, onSaved }: { row: BusinessRow; onSaved: Props["onSaved"] }) {
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState("");
  const status = effectiveStatus(row.status, row.expiry_date);

  async function update(newStatus: string, expiry: string | null, done: string) {
    setBusy(true);
    const { error } = await supabase.rpc("admin_update_subscription", {
      p_business_id: row.business_id, p_status: newStatus, p_expiry_date: expiry, p_amount: null, p_max_users: null,
    });
    setBusy(false);
    setMsg(error ? error.message : done);
    if (!error) await onSaved();
  }

  function addWeek() {
    const base = row.expiry_date && new Date(row.expiry_date) > new Date() ? new Date(row.expiry_date) : new Date();
    base.setDate(base.getDate() + 7);
    update(status === "active" ? "active" : "trial", base.toISOString(), `Extended to ${fmtDate(base.toISOString())}.`);
  }

  return (
    <section className="drawer-section">
      <h2>Quick actions</h2>
      <div className="row-actions">
        <button className="btn" disabled={busy} onClick={addWeek}>+7 days</button>
        {status === "suspended" ? (
          <button className="btn" disabled={busy} onClick={() => update("active", row.expiry_date, "Turned back on.")}>Turn back on</button>
        ) : (
          <button
            className="btn"
            disabled={busy}
            onClick={() => window.confirm(`Suspend ${row.business_name}? Their team can't use the app until you turn it back on.`) && update("suspended", row.expiry_date, "Suspended.")}
          >
            Suspend
          </button>
        )}
      </div>
      {msg && <p className="muted small">{msg}</p>}
    </section>
  );
}

// Which parts of the app the shop has. Only the admin changes this; the
// shop sees the list under More → My plan and asks on WhatsApp.
function Modules({ row, onSaved }: { row: BusinessRow; onSaved: Props["onSaved"] }) {
  const { modules: all, error: loadError } = useModulePrices();
  const [current, setCurrent] = useState<string[] | null | undefined>(undefined);
  const [chosen, setChosen] = useState<string[]>([]);
  const [price, setPrice] = useState(String(row.amount ?? 0));
  const [seats, setSeats] = useState(String(row.max_users ?? 1));
  const [presets, setPresets] = useState<PlanPreset[]>([]);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<{ ok: boolean; text: string } | null>(null);

  useEffect(() => {
    supabase
      .from("subscriptions")
      .select("modules")
      .eq("business_id", row.business_id)
      .maybeSingle()
      .then(({ data }) => {
        const list = (data?.modules as string[] | null) ?? null;
        setCurrent(list);
        setChosen(list ?? []);
      });
    supabase.rpc("admin_list_plan_presets").then(({ data }) => setPresets(((data ?? []) as PlanPreset[]).filter((p) => p.modules)));
  }, [row.business_id]);

  // A shop with no list yet (trials, older shops) has every module.
  useEffect(() => {
    if (current === null && all.length > 0 && chosen.length === 0) setChosen(all.map((m) => m.key));
  }, [current, all, chosen.length]);

  const suggested = modulesTotal(all, chosen);
  const changed =
    current === null ||
    (current !== undefined && (chosen.length !== current.length || chosen.some((k) => !current.includes(k)))) ||
    Number(price) !== Number(row.amount ?? 0) ||
    parseInt(seats, 10) !== Number(row.max_users ?? 1);

  async function save(e: FormEvent) {
    e.preventDefault();
    if (chosen.length === 0) return setMessage({ ok: false, text: "Choose at least one module." });
    const priceNum = Number(price);
    if (!(priceNum >= 0)) return setMessage({ ok: false, text: "Price can't be negative." });
    const seatsNum = parseInt(seats, 10);
    if (!(seatsNum >= 1)) return setMessage({ ok: false, text: "User limit must be 1 or more." });
    const turnedOff = current ? current.filter((k) => !chosen.includes(k)) : all.map((m) => m.key).filter((k) => !chosen.includes(k));
    if (
      turnedOff.length > 0 &&
      !window.confirm(
        `Turn off ${moduleNames(all, turnedOff)} for ${row.business_name}? Their data stays, but they can't open those parts of the app until you turn them back on.`,
      )
    )
      return;
    setBusy(true);
    setMessage(null);
    const { error } = await supabase.rpc("admin_update_subscription", {
      p_business_id: row.business_id,
      p_status: row.status,
      p_expiry_date: row.expiry_date,
      p_amount: priceNum,
      p_max_users: seatsNum,
      p_modules: chosen,
    });
    setBusy(false);
    if (error) return setMessage({ ok: false, text: error.message });
    setCurrent(chosen);
    setMessage({ ok: true, text: "Plan saved. The shop sees it the next time the app opens." });
    await onSaved();
  }

  return (
    <section className="drawer-section">
      <h2>Modules</h2>
      {loadError && <p className="error">{loadError}</p>}
      <p className="muted small">
        Now: <strong>{current === undefined ? "…" : moduleNames(all, current ?? null)}</strong>
        {current === null && " (trial or older shop — choose what they pay for)"}
      </p>
      {presets.length > 0 && (
        <div className="chips" style={{ marginBottom: 12 }}>
          {presets.map((p) => (
            <button
              key={p.id}
              type="button"
              className="chip"
              onClick={() => {
                setChosen(p.modules ?? []);
                setPrice(String(p.price));
                setSeats(String(p.seats));
              }}
            >
              {p.name} <span>{p.seats} seats · {money(p.price)}</span>
            </button>
          ))}
        </div>
      )}
      <form className="form-grid" onSubmit={save}>
        <div className="full">
          <ModulePicker all={all} value={chosen} onChange={setChosen} />
        </div>
        <label>
          Price / month (Rs)
          <input type="number" min="0" step="any" value={price} onChange={(e) => setPrice(e.target.value)} />
          <span className="muted small">
            Modules add up to {money(suggested)}.{" "}
            <button type="button" className="btn small ghost" onClick={() => setPrice(String(suggested))}>Use this</button>
          </span>
        </label>
        <label>
          User limit
          <input type="number" min="1" step="1" value={seats} onChange={(e) => setSeats(e.target.value)} />
        </label>
        {message && <p className={`${message.ok ? "success" : "error"} full`}>{message.text}</p>}
        <button className="btn primary full" disabled={busy || !changed}>{busy ? "Saving…" : "Save plan"}</button>
      </form>
    </section>
  );
}

function Fact({ label, value, sub, extra }: { label: string; value: string; sub?: string; extra?: ReactNode }) {
  return (
    <div className="fact">
      <dt>{label}</dt>
      <dd>
        {value} {extra}
        {sub && <div className="muted small">{sub}</div>}
      </dd>
    </div>
  );
}

function RecordPayment({ row, onSaved }: { row: BusinessRow; onSaved: Props["onSaved"] }) {
  const monthlyPrice = Number(row.amount ?? 0);
  const [months, setMonths] = useState(1);
  const [amount, setAmount] = useState(monthlyPrice > 0 ? String(monthlyPrice) : "");
  const [method, setMethod] = useState(METHODS[0]);
  const [reference, setReference] = useState("");
  const [couponCode, setCouponCode] = useState("");
  const [coupons, setCoupons] = useState<Coupon[]>([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [done, setDone] = useState<{ amount: number; until: string } | null>(null);

  useEffect(() => {
    supabase.rpc("admin_list_coupons").then(({ data }) => setCoupons(((data ?? []) as Coupon[]).filter((c) => c.active)));
  }, []);
  const coupon = coupons.find((c) => c.code === couponCode.trim().toUpperCase());
  const gross = Number(amount) || 0;
  const discount = coupon
    ? Math.min(gross, coupon.percent_off ? Math.round((gross * coupon.percent_off) / 100) : Number(coupon.amount_off ?? 0))
    : 0;

  const base = row.expiry_date && new Date(row.expiry_date) > new Date() ? new Date(row.expiry_date) : new Date();
  const previewExpiry = addMonths(base, months);

  function changeMonths(m: number) {
    setMonths(m);
    if (monthlyPrice > 0) setAmount(String(monthlyPrice * m));
  }

  async function submit(e: FormEvent) {
    e.preventDefault();
    const value = Math.round((Number(amount) - discount) * 100) / 100;
    if (couponCode.trim() && !coupon) {
      setError("That coupon doesn't exist or is turned off.");
      return;
    }
    if (!(value > 0)) {
      setError("Enter the amount received.");
      return;
    }
    if (!window.confirm(`Record ${money(value)} from ${row.business_name} and extend by ${months} month(s)?`)) return;
    setBusy(true);
    setError("");
    const { data, error } = await supabase.rpc("admin_record_subscription_payment", {
      p_business_id: row.business_id,
      p_amount: value,
      p_months: months,
      p_method: method,
      p_reference: reference,
      p_coupon_code: coupon ? coupon.code : null,
      p_discount: discount,
    });
    setBusy(false);
    if (error) {
      setError(error.message);
      return;
    }
    setDone({ amount: value, until: data as string });
    setReference("");
    await onSaved();
  }

  const receipt =
    done &&
    whatsappLink(
      row.business_phone,
      `Shukriya! ${money(done.amount)} mil gaye. Aap ki EZBZ subscription (${row.business_name}) ${fmtDate(done.until)} tak active hai.`,
    );

  return (
    <section className="drawer-section">
      <h2>Record payment</h2>
      <p className="muted small">
        Marks the subscription active and extends it. Remaining days are kept.
      </p>
      <form className="form-grid" onSubmit={submit}>
        <label>
          Period
          <select value={months} onChange={(e) => changeMonths(Number(e.target.value))}>
            {MONTH_OPTIONS.map((m) => (
              <option key={m} value={m}>{m} {m === 1 ? "month" : "months"}</option>
            ))}
          </select>
        </label>
        <label>
          Amount received (Rs)
          <input type="number" min="1" step="any" inputMode="decimal" value={amount}
            onChange={(e) => setAmount(e.target.value)} required />
        </label>
        <label>
          Method
          <select value={method} onChange={(e) => setMethod(e.target.value)}>
            {METHODS.map((m) => <option key={m}>{m}</option>)}
          </select>
        </label>
        <label>
          Reference / TID (optional)
          <input value={reference} onChange={(e) => setReference(e.target.value)} placeholder="e.g. JazzCash TID" />
        </label>
        <label>
          Coupon (optional)
          <input value={couponCode} onChange={(e) => setCouponCode(e.target.value.toUpperCase())} placeholder="e.g. FIRST50" list="coupon-codes" />
          <datalist id="coupon-codes">
            {coupons.map((c) => <option key={c.code} value={c.code} />)}
          </datalist>
        </label>
        <p className="preview full">
          {discount > 0 && <>Coupon {coupon?.code}: -{money(discount)} · They pay <strong>{money(gross - discount)}</strong> · </>}
          New expiry: <strong>{fmtDate(previewExpiry.toISOString())}</strong>
        </p>
        {error && <p className="error full">{error}</p>}
        <button className="btn primary full" disabled={busy}>
          {busy ? "Saving…" : "Record payment"}
        </button>
      </form>
      {done && (
        <p className="success">
          Saved — active until {fmtDate(done.until)}.{" "}
          {receipt && <a href={receipt} target="_blank" rel="noreferrer">Send WhatsApp receipt</a>}
        </p>
      )}
    </section>
  );
}

function ManualEdit({ row, onSaved }: { row: BusinessRow; onSaved: Props["onSaved"] }) {
  const effective = effectiveStatus(row.status, row.expiry_date);
  const [status, setStatus] = useState(effective === "pending" ? "trial" : effective);
  const [expiry, setExpiry] = useState(row.expiry_date ? toLocalDateInput(row.expiry_date) : "");
  const [maxUsers, setMaxUsers] = useState(String(row.max_users ?? 1));
  const [price, setPrice] = useState(String(row.amount ?? 0));
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<{ ok: boolean; text: string } | null>(null);
  const [presets, setPresets] = useState<PlanPreset[]>([]);
  useEffect(() => {
    supabase.rpc("admin_list_plan_presets").then(({ data }) => setPresets((data ?? []) as PlanPreset[]));
  }, []);

  async function submit(e: FormEvent) {
    e.preventDefault();
    const seats = parseInt(maxUsers, 10);
    if (!(seats >= 1)) {
      setMessage({ ok: false, text: "User limit must be 1 or more." });
      return;
    }
    const priceNum = Number(price);
    if (!(priceNum >= 0)) {
      setMessage({ ok: false, text: "Price can't be negative." });
      return;
    }
    setBusy(true);
    setMessage(null);
    const { error } = await supabase.rpc("admin_update_subscription", {
      p_business_id: row.business_id,
      p_status: status,
      // End of the chosen day in Pakistan time.
      p_expiry_date: expiry ? `${expiry}T23:59:59+05:00` : null,
      p_amount: priceNum,
      p_max_users: seats,
    });
    setBusy(false);
    if (error) {
      setMessage({ ok: false, text: error.message });
      return;
    }
    setMessage({ ok: true, text: "Subscription updated." });
    await onSaved();
  }

  return (
    <details className="drawer-section">
      <summary>Edit subscription manually</summary>
      <p className="muted small">For corrections, trials and free extensions. No payment is recorded.</p>
      {presets.length > 0 && (
        <div className="chips" style={{ marginBottom: 12 }}>
          {presets.map((p) => (
            <button
              key={p.id}
              type="button"
              className="chip"
              onClick={() => {
                setMaxUsers(String(p.seats));
                setPrice(String(p.price));
              }}
            >
              {p.name} <span>{p.seats} seats · {money(p.price)}</span>
            </button>
          ))}
        </div>
      )}
      <form className="form-grid" onSubmit={submit}>
        <label>
          Status
          <select value={status} onChange={(e) => setStatus(e.target.value as typeof status)}>
            {EDIT_STATUSES.map((s) => <option key={s} value={s}>{s[0].toUpperCase() + s.slice(1)}</option>)}
          </select>
        </label>
        <label>
          Expiry date
          <input type="date" value={expiry} onChange={(e) => setExpiry(e.target.value)} />
        </label>
        <label>
          User limit
          <input type="number" min="1" step="1" value={maxUsers} onChange={(e) => setMaxUsers(e.target.value)} />
        </label>
        <label>
          Price / month (Rs)
          <input type="number" min="0" step="any" value={price} onChange={(e) => setPrice(e.target.value)} />
        </label>
        {message && <p className={`${message.ok ? "success" : "error"} full`}>{message.text}</p>}
        <button className="btn full" disabled={busy}>{busy ? "Saving…" : "Save changes"}</button>
      </form>
    </details>
  );
}

function toLocalDateInput(iso: string): string {
  const d = new Date(iso);
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}
