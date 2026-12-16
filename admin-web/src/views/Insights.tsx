import { useEffect, useMemo, useState } from "react";
import { supabase } from "../lib/supabase";
import type { PaymentRow, UsageStats } from "../lib/types";
import { money } from "../lib/format";

const short = new Intl.NumberFormat("en-PK", { notation: "compact", maximumFractionDigits: 1 });

// Revenue per month for the last 12 months, from recorded payments. The
// current month is the one bar in the accent.
export function RevenueChart({ payments }: { payments: PaymentRow[] }) {
  const months = useMemo(() => {
    const now = new Date();
    const list = Array.from({ length: 12 }, (_, i) => {
      const d = new Date(now.getFullYear(), now.getMonth() - 11 + i, 1);
      return { key: `${d.getFullYear()}-${d.getMonth()}`, label: d.toLocaleDateString("en-GB", { month: "short" }), total: 0 };
    });
    for (const p of payments) {
      const d = new Date(p.created_at);
      const m = list.find((x) => x.key === `${d.getFullYear()}-${d.getMonth()}`);
      if (m) m.total += Number(p.amount);
    }
    return list;
  }, [payments]);
  const max = Math.max(...months.map((m) => m.total), 1);
  const year = months.reduce((s, m) => s + m.total, 0);
  // Three guide lines at round-ish steps of the tallest month.
  const guides = [1, 0.66, 0.33].map((f) => max * f);

  return (
    <section className="card chart-card">
      <div className="card-head">
        <h2>Revenue by month</h2>
        <span className="muted small">{money(year)} in 12 months</span>
      </div>
      <div className="chart">
        <div className="chart-grid" aria-hidden="true">
          {guides.map((g) => (
            <div key={g} className="chart-line" style={{ bottom: `${(g / max) * 100}%` }}>
              <span>{year > 0 ? short.format(g) : ""}</span>
            </div>
          ))}
        </div>
        <div className="bars">
          {months.map((m, i) => (
            <div key={m.key} className="bar-col" title={`${m.label}: ${money(m.total)}`}>
              <div className={`bar${i === months.length - 1 ? " current" : ""}`} style={{ height: `${Math.max((m.total / max) * 100, 1)}%` }} />
            </div>
          ))}
        </div>
      </div>
      <div className="bar-labels" aria-hidden="true">
        {months.map((m) => (
          <span key={m.key}>{m.label}</span>
        ))}
      </div>
    </section>
  );
}

// How much the app is used: shops selling each day, and how many trials
// turn into paying shops.
export function UsagePanel() {
  const [stats, setStats] = useState<UsageStats | null>(null);
  const [error, setError] = useState("");

  useEffect(() => {
    supabase.rpc("admin_usage_stats").then(({ data, error }) => {
      if (error) setError(error.message);
      else setStats(data as UsageStats);
    });
  }, []);

  if (error) return <p className="error">Usage: {error}</p>;
  if (!stats) return <section className="card" />;
  const max = Math.max(...stats.daily.map((d) => d.businesses), 1);
  const conversion = stats.businesses > 0 ? Math.round((stats.ever_paid / stats.businesses) * 100) : 0;
  const lines: [string, string][] = [
    ["Sold something in 7 days", `${stats.active_7d}`],
    ["Sold something in 30 days", `${stats.active_30d} of ${stats.businesses}`],
    ["Have ever paid", `${stats.ever_paid} (${conversion}%)`],
    ["Paid before, now lapsed", `${stats.churned}`],
    ["Trial ended without paying", `${stats.trial_lapsed}`],
  ];

  return (
    <section className="card">
      <div className="card-head">
        <h2>Usage</h2>
      </div>
      <ul className="figure-list">
        {lines.map(([label, value]) => (
          <li key={label}>
            <span className="muted">{label}</span>
            <span className="fig">{value}</span>
          </li>
        ))}
      </ul>
      <div className="mini">
        <div className="muted small">Shops with sales each day, last 30 days</div>
        <div className="mini-bars">
          {stats.daily.map((d) => (
            <div key={d.day} title={`${d.day}: ${d.businesses} shops, ${d.orders} orders`} style={{ height: `${Math.max((d.businesses / max) * 100, 4)}%` }} />
          ))}
        </div>
      </div>
    </section>
  );
}
