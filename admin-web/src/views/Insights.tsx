import { useEffect, useMemo, useState } from "react";
import { supabase } from "../lib/supabase";
import type { PaymentRow, UsageStats } from "../lib/types";
import { money } from "../lib/format";

// Revenue per month for the last 12 months, from recorded payments.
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

  return (
    <section className="card section">
      <h2>
        Revenue by month <span className="count">{money(year)} in 12 months</span>
      </h2>
      <div className="bars">
        {months.map((m, i) => (
          <div key={m.key} className="bar-col" title={`${m.label}: ${money(m.total)}`}>
            <div className="bar-value">{m.total > 0 ? money(m.total).replace("Rs ", "") : ""}</div>
            <div className={`bar${i === months.length - 1 ? " current" : ""}`} style={{ height: `${Math.max((m.total / max) * 140, 2)}px` }} />
            <div className="bar-label">{m.label}</div>
          </div>
        ))}
      </div>
    </section>
  );
}

// How much the app is used: businesses selling each day, and how many
// trials turn into paying shops.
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
  if (!stats) return null;
  const max = Math.max(...stats.daily.map((d) => d.businesses), 1);
  const conversion = stats.businesses > 0 ? Math.round((stats.ever_paid / stats.businesses) * 100) : 0;

  return (
    <section className="card section">
      <h2>Usage</h2>
      <div className="usage-grid">
        <div><div className="stat-value">{stats.active_7d}</div><div className="stat-hint">businesses sold something in 7 days</div></div>
        <div><div className="stat-value">{stats.active_30d}</div><div className="stat-hint">in 30 days, of {stats.businesses}</div></div>
        <div><div className="stat-value">{conversion}%</div><div className="stat-hint">have ever paid ({stats.ever_paid})</div></div>
        <div><div className="stat-value">{stats.churned}</div><div className="stat-hint">paid before, now lapsed</div></div>
        <div><div className="stat-value">{stats.trial_lapsed}</div><div className="stat-hint">trial ended without paying</div></div>
      </div>
      <p className="muted small" style={{ margin: "16px 0 8px" }}>Businesses with sales, last 30 days</p>
      <div className="bars small-bars">
        {stats.daily.map((d) => (
          <div key={d.day} className="bar-col" title={`${d.day}: ${d.businesses} businesses, ${d.orders} orders`}>
            <div className="bar" style={{ height: `${Math.max((d.businesses / max) * 80, 2)}px` }} />
          </div>
        ))}
      </div>
    </section>
  );
}
