import { useEffect, useState, type FormEvent } from "react";
import { supabase } from "../lib/supabase";
import type { BusinessDetail, BusinessRow, Coupon, PaymentRow, PlanPreset, UserRow } from "../lib/types";
import { openReceipt } from "../lib/receipt";
import { addMonths, effectiveStatus, fmtDate, money, relDays, whatsappLink } from "../lib/format";
import { StatusBadge } from "./StatusBadge";
import { DangerZone } from "./DangerZone";
import { Icon } from "./Icon";
import {
  matchingPack,
  ModulePicker,
  moduleNames,
  modulesTotal,
  PackPicker,
  PlanSlip,
  useModulePrices,
} from "./ModulePicker";

const MONTH_OPTIONS = [1, 3, 6, 12];
const METHODS = ["JazzCash", "EasyPaisa", "Bank transfer", "Cash", "Other"];
const EDIT_STATUSES = ["trial", "active", "expired", "suspended", "cancelled"];

type Tab = "plan" | "payments" | "shop";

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
  const [tab, setTab] = useState<Tab>("plan");

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);

  const wa = whatsappLink(row.business_phone, `Assalam o Alaikum! EZBZ team se (${row.business_name}).`);
  const tabs: { key: Tab; label: string }[] = [
    { key: "plan", label: "Plan" },
    { key: "payments", label: payments.length ? `Payments (${payments.length})` : "Payments" },
    { key: "shop", label: "Shop and team" },
  ];

  return (
    <div className="overlay" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <aside className="drawer" role="dialog" aria-label={row.business_name}>
        <header className="drawer-head">
          <div>
            <h1>{row.business_name}</h1>
            <div className="drawer-sub">
              <StatusBadge status={status} />
              <span>{row.category ?? "Business"}</span>
              <span>Joined {fmtDate(row.created_at)}</span>
            </div>
          </div>
          <button className="icon-btn" onClick={onClose} aria-label="Close">
            <Icon name="x" />
          </button>
        </header>

        <div className="contact">
          <div>
            <div>{row.owner_name ?? "No owner name"}</div>
            <div className="muted small">
              {row.owner_email ?? "—"}
              {row.business_phone ? ` · ${row.business_phone}` : ""}
            </div>
          </div>
          {wa && (
            <a className="btn sm" href={wa} target="_blank" rel="noreferrer">
              <Icon name="chat" /> WhatsApp
            </a>
          )}
        </div>

        <dl className="keyfigs">
          <Fact label="Pays / month" value={money(row.amount)} />
          <Fact label="Users" value={`${row.member_count} of ${row.max_users ?? "—"}`} />
          <Fact label="Orders, 30 days" value={String(row.orders_last_30d)} sub={row.last_order_at ? `Last ${relDays(row.last_order_at)}` : "No sales yet"} />
          <Fact label="Paid in total" value={money(row.total_paid)} />
        </dl>

        <nav className="tabs-line" role="tablist">
          {tabs.map((t) => (
            <button
              key={t.key}
              role="tab"
              aria-selected={tab === t.key}
              className={tab === t.key ? "on" : ""}
              onClick={() => setTab(t.key)}
            >
              {t.label}
            </button>
          ))}
        </nav>

        {tab === "plan" &&
          (hasSubscription ? (
            <>
              <Subscription row={row} onSaved={onSaved} />
              <Plan row={row} onSaved={onSaved} />
            </>
          ) : (
            <p className="error">This business has no subscription record, so its plan can't be set here.</p>
          ))}

        {tab === "payments" && (
          <>
            {hasSubscription && <RecordPayment row={row} onSaved={onSaved} />}
            <section className="block">
              <h2>History</h2>
              {payments.length === 0 ? (
                <p className="muted">No payments recorded.</p>
              ) : (
                <ul className="rows">
                  {payments.map((p) => (
                    <li key={p.id}>
                      <div className="row-main">
                        <span className="fig">{money(p.amount)}</span>
                        <span className="muted small">
                          {fmtDate(p.created_at)} · {p.months} mo · {p.method ?? "—"}
                          {p.reference ? ` · ${p.reference}` : ""} · until {fmtDate(p.new_expiry_date)}
                        </span>
                      </div>
                      <button className="btn sm ghost" onClick={() => openReceipt(p, row)}>
                        <Icon name="receipt" /> Receipt
                      </button>
                    </li>
                  ))}
                </ul>
              )}
            </section>
          </>
        )}

        {tab === "shop" && (
          <>
            <Inside businessId={row.business_id} />
            <section className="block">
              <h2>Team</h2>
              {team.length === 0 ? (
                <p className="muted">No one is linked to this business.</p>
              ) : (
                <ul className="rows">
                  {team.map((u) => {
                    const membership = u.businesses.find((b) => b.business_id === row.business_id);
                    return (
                      <li key={u.user_id}>
                        <button className="row-main link" onClick={() => onOpenUser(u.user_id)}>
                          <span>{u.full_name || u.email}</span>
                          <span className="muted small">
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
            <DangerZone
              title="Delete business"
              confirmText={row.business_name}
              buttonLabel="Delete this business"
              description={`Removes ${row.business_name} and everything in it: products, sales, customers, udhaar, suppliers, expenses, returns, payments and its subscription, even if balances are still open. The people in it stay as users. This can't be undone.`}
              onConfirm={async () => {
                const { error } = await supabase.rpc("admin_delete_business", { p_business_id: row.business_id });
                if (error) throw new Error(error.message);
                onClose();
                await onSaved();
              }}
            />
          </>
        )}
      </aside>
    </div>
  );
}

// Status and end date, with one-click changes and a small form to set them
// by hand. Price, users and modules live in the plan below.
function Subscription({ row, onSaved }: { row: BusinessRow; onSaved: Props["onSaved"] }) {
  const effective = effectiveStatus(row.status, row.expiry_date);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [editing, setEditing] = useState(false);
  const [status, setStatus] = useState(effective === "pending" ? "trial" : effective);
  const [expiry, setExpiry] = useState(row.expiry_date ? toLocalDateInput(row.expiry_date) : "");

  async function update(newStatus: string, newExpiry: string | null, done: string) {
    setBusy(true);
    const { error } = await supabase.rpc("admin_update_subscription", {
      p_business_id: row.business_id,
      p_status: newStatus,
      p_expiry_date: newExpiry,
      p_amount: null,
      p_max_users: null,
    });
    setBusy(false);
    setMsg(error ? { ok: false, text: error.message } : { ok: true, text: done });
    if (!error) {
      setEditing(false);
      await onSaved();
    }
  }

  function addWeek() {
    const base = row.expiry_date && new Date(row.expiry_date) > new Date() ? new Date(row.expiry_date) : new Date();
    base.setDate(base.getDate() + 7);
    update(effective === "active" ? "active" : "trial", base.toISOString(), `Extended to ${fmtDate(base.toISOString())}`);
  }

  function saveDates(e: FormEvent) {
    e.preventDefault();
    // End of the chosen day in Pakistan time.
    update(status, expiry ? `${expiry}T23:59:59+05:00` : null, "Subscription updated");
  }

  const ended = row.expiry_date && new Date(row.expiry_date) <= new Date();

  return (
    <section className="block">
      <h2>Subscription</h2>
      <p className="lead">
        {row.expiry_date ? (
          <>
            {ended ? "Ended" : "Ends"} <strong>{fmtDate(row.expiry_date)}</strong>
            <span className="muted">, {relDays(row.expiry_date)}</span>
          </>
        ) : (
          "No end date"
        )}
      </p>
      <div className="row-actions">
        <button className="btn" disabled={busy} onClick={addWeek}>Add 7 days</button>
        {effective === "suspended" ? (
          <button className="btn" disabled={busy} onClick={() => update("active", row.expiry_date, "Turned back on")}>
            Turn back on
          </button>
        ) : (
          <button
            className="btn"
            disabled={busy}
            onClick={() =>
              window.confirm(`Suspend ${row.business_name}? Their team can't use the app until you turn it back on.`) &&
              update("suspended", row.expiry_date, "Suspended")
            }
          >
            Suspend
          </button>
        )}
        <button className="btn ghost" onClick={() => setEditing((v) => !v)} aria-expanded={editing}>
          {editing ? "Close" : "Set status or date"}
        </button>
      </div>
      {editing && (
        <form className="form-grid inset" onSubmit={saveDates}>
          <label>
            Status
            <select value={status} onChange={(e) => setStatus(e.target.value as typeof status)}>
              {EDIT_STATUSES.map((s) => (
                <option key={s} value={s}>{s[0].toUpperCase() + s.slice(1)}</option>
              ))}
            </select>
          </label>
          <label>
            Ends on
            <input type="date" value={expiry} onChange={(e) => setExpiry(e.target.value)} />
          </label>
          <p className="hint full">For corrections and free days. No payment is recorded.</p>
          <button className="btn primary full" disabled={busy}>{busy ? "Saving…" : "Save"}</button>
        </form>
      )}
      {msg && <p className={msg.ok ? "success" : "error"}>{msg.text}</p>}
    </section>
  );
}

// What the shop pays for: its modules, monthly price and user limit, all in
// one place. Only the admin changes this; the shop sees it under My plan.
function Plan({ row, onSaved }: { row: BusinessRow; onSaved: Props["onSaved"] }) {
  const { modules: all, error: loadError } = useModulePrices();
  const [current, setCurrent] = useState<string[] | null | undefined>(undefined);
  const [packs, setPacks] = useState<PlanPreset[]>([]);
  const [editing, setEditing] = useState(false);
  const [chosen, setChosen] = useState<string[]>([]);
  const [price, setPrice] = useState(String(row.amount ?? 0));
  const [seats, setSeats] = useState(String(row.max_users ?? 1));
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<{ ok: boolean; text: string } | null>(null);

  useEffect(() => {
    supabase
      .from("subscriptions")
      .select("modules")
      .eq("business_id", row.business_id)
      .maybeSingle()
      .then(({ data }) => setCurrent((data?.modules as string[] | null) ?? null));
    supabase
      .rpc("admin_list_plan_presets")
      .then(({ data }) => setPacks(((data ?? []) as PlanPreset[]).filter((p) => p.modules)));
  }, [row.business_id]);

  // A shop with no list yet (trials, older shops) has every module.
  const currentKeys = current ?? all.map((m) => m.key);
  const currentPack = matchingPack(packs, current ?? null);
  const suggested = modulesTotal(all, chosen);
  const ready = current !== undefined && all.length > 0;

  function startEdit() {
    setChosen(currentKeys);
    setPrice(String(row.amount ?? 0));
    setSeats(String(row.max_users ?? 1));
    setMessage(null);
    setEditing(true);
  }

  function pickPack(p: PlanPreset) {
    setChosen(p.modules ?? []);
    setPrice(String(p.price));
    setSeats(String(p.seats));
  }

  async function save(e: FormEvent) {
    e.preventDefault();
    if (chosen.length === 0) return setMessage({ ok: false, text: "Choose at least one module" });
    const priceNum = Number(price);
    if (!(priceNum >= 0)) return setMessage({ ok: false, text: "Price can't be negative" });
    const seatsNum = parseInt(seats, 10);
    if (!(seatsNum >= 1)) return setMessage({ ok: false, text: "Users allowed must be 1 or more" });
    const turnedOff = currentKeys.filter((k) => !chosen.includes(k));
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
    setEditing(false);
    setMessage({ ok: true, text: "Plan saved. The shop sees it the next time the app opens." });
    await onSaved();
  }

  if (!editing) {
    return (
      <section className="block">
        <div className="block-head">
          <h2>
            Plan
            {current !== undefined && (
              <span className="muted"> · {current === null ? "Every module, not chosen yet" : (currentPack?.name ?? "Custom")}</span>
            )}
          </h2>
          <button className="btn primary sm" onClick={startEdit} disabled={!ready}>
            Change plan
          </button>
        </div>
        {loadError && <p className="error">{loadError}</p>}
        {current === null && (
          <p className="hint">A trial or older shop has every module. Change the plan to choose what they pay for.</p>
        )}
        {ready && (
          <PlanSlip all={all} keys={currentKeys} price={Number(row.amount ?? 0)} seats={Number(row.max_users ?? 1)} />
        )}
        {message && <p className={message.ok ? "success" : "error"}>{message.text}</p>}
      </section>
    );
  }

  const n = packs.length > 0 ? 1 : 0;
  return (
    <section className="block">
      <div className="block-head">
        <h2>Change plan</h2>
        <button className="btn ghost sm" onClick={() => setEditing(false)}>Cancel</button>
      </div>
      <form onSubmit={save} className="steps">
        {packs.length > 0 && (
          <div className="step">
            <div className="step-head">
              <span className="step-no">1</span>
              <span>Start from a pack</span>
              <span className="muted">or tick modules yourself</span>
            </div>
            <PackPicker packs={packs} all={all} selected={matchingPack(packs, chosen)?.id} onPick={pickPack} />
          </div>
        )}
        <div className="step">
          <div className="step-head">
            <span className="step-no">{n + 1}</span>
            <span>Modules they can use</span>
          </div>
          <ModulePicker all={all} value={chosen} onChange={setChosen} />
        </div>
        <div className="step">
          <div className="step-head">
            <span className="step-no">{n + 2}</span>
            <span>Price and users</span>
          </div>
          <div className="form-grid">
            <label>
              They pay each month (Rs)
              <input type="number" min="0" step="any" value={price} onChange={(e) => setPrice(e.target.value)} />
              <span className="hint">
                Modules add up to {money(suggested)}
                {Number(price) !== suggested && (
                  <>
                    {" · "}
                    <button type="button" className="text-btn" onClick={() => setPrice(String(suggested))}>
                      Use this
                    </button>
                  </>
                )}
              </span>
            </label>
            <label>
              Users allowed
              <input type="number" min="1" step="1" value={seats} onChange={(e) => setSeats(e.target.value)} />
            </label>
          </div>
        </div>
        {message && <p className={message.ok ? "success" : "error"}>{message.text}</p>}
        <div className="row-actions">
          <button className="btn primary" disabled={busy}>{busy ? "Saving…" : "Save plan"}</button>
          <button type="button" className="btn ghost" onClick={() => setEditing(false)}>Cancel</button>
        </div>
      </form>
    </section>
  );
}

// What's inside the business: stock, customers, sales and the latest orders.
function Inside({ businessId }: { businessId: string }) {
  const [d, setD] = useState<BusinessDetail | null>(null);
  useEffect(() => {
    supabase.rpc("admin_business_detail", { p_business_id: businessId }).then(({ data }) => setD(data as BusinessDetail));
  }, [businessId]);
  if (!d) return <p className="muted block">Loading…</p>;
  return (
    <section className="block">
      <h2>Inside the shop</h2>
      <dl className="facts">
        <Fact label="Products" value={String(d.products)} sub={`${d.low_stock} low on stock`} />
        <Fact label="Customers" value={String(d.customers)} sub={`${money(d.receivables)} udhaar`} />
        <Fact label="Sales, 30 days" value={money(d.sales_30d)} sub={`${money(d.sales_all)} all time`} />
        <Fact label="Returns, 30 days" value={money(d.returns_30d)} />
        <Fact label="Expenses, 30 days" value={money(d.expenses_30d)} />
        <Fact label="Purchases, 30 days" value={money(d.purchases_30d)} sub={`${d.suppliers} suppliers`} />
      </dl>
      {d.recent_orders.length > 0 && (
        <>
          <h3>Latest orders</h3>
          <ul className="rows">
            {d.recent_orders.map((o) => (
              <li key={o.order_number + o.created_at}>
                <div className="row-main">
                  <span>{o.order_number}</span>
                  <span className="muted small">
                    {o.customer ?? "Walk-in"} · {fmtDate(o.created_at)}
                    {o.status !== "completed" ? ` · ${o.status}` : ""}
                  </span>
                </div>
                <span className="fig">{money(o.total)}</span>
              </li>
            ))}
          </ul>
        </>
      )}
    </section>
  );
}

function Fact({ label, value, sub }: { label: string; value: string; sub?: string }) {
  return (
    <div className="fact">
      <dt>{label}</dt>
      <dd>
        {value}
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
      setError("That coupon doesn't exist or is turned off");
      return;
    }
    if (!(value > 0)) {
      setError("Enter the amount received");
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
    <section className="block">
      <h2>Record a payment</h2>
      <p className="hint">Marks the subscription active and extends it. Days already left are kept.</p>
      <form className="form-grid" onSubmit={submit}>
        <label>
          Period
          <select value={months} onChange={(e) => changeMonths(Number(e.target.value))}>
            {MONTH_OPTIONS.map((m) => (
              <option key={m} value={m}>
                {m} {m === 1 ? "month" : "months"}
              </option>
            ))}
          </select>
        </label>
        <label>
          Amount received (Rs)
          <input
            type="number"
            min="1"
            step="any"
            inputMode="decimal"
            value={amount}
            onChange={(e) => setAmount(e.target.value)}
            required
          />
        </label>
        <label>
          Method
          <select value={method} onChange={(e) => setMethod(e.target.value)}>
            {METHODS.map((m) => (
              <option key={m}>{m}</option>
            ))}
          </select>
        </label>
        <label>
          Reference or TID
          <input value={reference} onChange={(e) => setReference(e.target.value)} placeholder="Optional" />
        </label>
        <label>
          Coupon
          <input
            value={couponCode}
            onChange={(e) => setCouponCode(e.target.value.toUpperCase())}
            placeholder="Optional"
            list="coupon-codes"
          />
          <datalist id="coupon-codes">
            {coupons.map((c) => (
              <option key={c.code} value={c.code} />
            ))}
          </datalist>
        </label>
        <div className="summary full">
          {discount > 0 && (
            <>
              <div>
                <span>Coupon {coupon?.code}</span>
                <span className="fig">−{money(discount)}</span>
              </div>
              <div>
                <span>They pay</span>
                <span className="fig">{money(gross - discount)}</span>
              </div>
            </>
          )}
          <div>
            <span>New end date</span>
            <span>{fmtDate(previewExpiry.toISOString())}</span>
          </div>
        </div>
        {error && <p className="error full">{error}</p>}
        <button className="btn primary full" disabled={busy}>
          {busy ? "Saving…" : "Record payment"}
        </button>
      </form>
      {done && (
        <p className="success">
          Saved. Active until {fmtDate(done.until)}.{" "}
          {receipt && (
            <a href={receipt} target="_blank" rel="noreferrer">
              Send receipt on WhatsApp
            </a>
          )}
        </p>
      )}
    </section>
  );
}

function toLocalDateInput(iso: string): string {
  const d = new Date(iso);
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}
