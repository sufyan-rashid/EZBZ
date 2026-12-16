import { useCallback, useEffect, useState } from "react";
import { supabase } from "./lib/supabase";
import type { BusinessRow, PaymentRow, UserRow } from "./lib/types";
import { Overview } from "./views/Overview";
import { Businesses } from "./views/Businesses";
import { Payments } from "./views/Payments";
import { BusinessDrawer } from "./views/BusinessDrawer";
import { Users } from "./views/Users";
import { UserDrawer } from "./views/UserDrawer";
import { Announcements, Coupons, Plans } from "./views/Tools";
import { Icon, type IconName } from "./views/Icon";

type Page = {
  key: string;
  label: string;
  icon: IconName;
  title: string;
  sub: string;
};

const MAIN: Page[] = [
  { key: "overview", label: "Overview", icon: "overview", title: "Overview", sub: "Money in, who uses the app, and who to follow up with" },
  { key: "businesses", label: "Businesses", icon: "store", title: "Businesses", sub: "Every shop, its plan and when it ends" },
  { key: "users", label: "Users", icon: "users", title: "Users", sub: "Everyone who can log in, and the shops they belong to" },
  { key: "payments", label: "Payments", icon: "wallet", title: "Payments", sub: "Subscription payments you have recorded" },
];
const SETUP: Page[] = [
  { key: "plans", label: "Plans and modules", icon: "plans", title: "Plans and modules", sub: "What each part of the app costs, and the packs built from them" },
  { key: "coupons", label: "Coupons", icon: "ticket", title: "Coupons", sub: "Discount codes for recorded payments" },
  { key: "announcements", label: "Announcements", icon: "megaphone", title: "Announcements", sub: "A message on every shop's dashboard" },
];
const PAGES = [...MAIN, ...SETUP];

function pageFromHash(): string {
  const h = window.location.hash.slice(1);
  if (h === "tools") return "plans";
  return PAGES.some((p) => p.key === h) ? h : "overview";
}

export function Panel({ email }: { email: string }) {
  const [page, setPage] = useState(pageFromHash);
  const [rows, setRows] = useState<BusinessRow[]>([]);
  const [payments, setPayments] = useState<PaymentRow[]>([]);
  const [users, setUsers] = useState<UserRow[]>([]);
  const [openUserId, setOpenUserId] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [openId, setOpenId] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    const [overview, paid, people] = await Promise.all([
      supabase.rpc("admin_business_overview"),
      supabase.rpc("admin_list_subscription_payments", { p_limit: 1000 }),
      supabase.rpc("admin_list_users"),
    ]);
    setLoading(false);
    const err = overview.error ?? paid.error ?? people.error;
    if (err) {
      setError(err.message);
      return;
    }
    setError("");
    setRows((overview.data ?? []) as BusinessRow[]);
    setPayments((paid.data ?? []) as PaymentRow[]);
    setUsers((people.data ?? []) as UserRow[]);
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  useEffect(() => {
    const onHash = () => {
      setPage(pageFromHash());
      setOpenId(null);
      setOpenUserId(null);
    };
    window.addEventListener("hashchange", onHash);
    return () => window.removeEventListener("hashchange", onHash);
  }, []);

  const current = PAGES.find((p) => p.key === page) ?? PAGES[0];
  const openRow = rows.find((r) => r.business_id === openId) ?? null;
  const openUser = users.find((u) => u.user_id === openUserId) ?? null;

  const navLink = (p: Page) => (
    <a key={p.key} href={`#${p.key}`} className={page === p.key ? "on" : ""} aria-current={page === p.key ? "page" : undefined}>
      <Icon name={p.icon} />
      <span>{p.label}</span>
    </a>
  );

  return (
    <div className="app">
      <aside className="side">
        <div className="side-brand">
          <img src="/favicon.svg" alt="" />
          <span>EZBZ</span>
          <span className="muted">Admin</span>
        </div>
        <nav className="nav">
          {MAIN.map(navLink)}
          <div className="nav-label">Setup</div>
          {SETUP.map(navLink)}
        </nav>
        <div className="side-foot">
          <div className="muted small side-email" title={email}>{email}</div>
          <button className="btn ghost sm" onClick={() => supabase.auth.signOut()}>
            <Icon name="logout" /> Sign out
          </button>
        </div>
      </aside>

      <main className="main">
        <div className="page">
          <header className="page-head">
            <div>
              <h1>{current.title}</h1>
              <p className="page-sub">{current.sub}</p>
            </div>
            <button className="btn sm" onClick={load} disabled={loading}>
              <Icon name="refresh" /> {loading ? "Loading…" : "Refresh"}
            </button>
          </header>

          {error && <p className="error">Couldn't load data: {error}</p>}
          {page === "overview" && <Overview rows={rows} payments={payments} onOpen={setOpenId} />}
          {page === "businesses" && <Businesses rows={rows} onOpen={setOpenId} />}
          {page === "users" && <Users users={users} onOpen={setOpenUserId} />}
          {page === "payments" && <Payments payments={payments} onOpen={setOpenId} />}
          {page === "plans" && <Plans />}
          {page === "coupons" && <Coupons />}
          {page === "announcements" && <Announcements />}
        </div>
      </main>

      {openRow && (
        <BusinessDrawer
          key={openRow.business_id}
          row={openRow}
          payments={payments.filter((p) => p.business_id === openRow.business_id)}
          team={users.filter((u) => u.businesses.some((b) => b.business_id === openRow.business_id))}
          onOpenUser={(id) => {
            setOpenId(null);
            setOpenUserId(id);
          }}
          onClose={() => setOpenId(null)}
          onSaved={load}
        />
      )}

      {openUser && (
        <UserDrawer
          key={openUser.user_id}
          user={openUser}
          onClose={() => setOpenUserId(null)}
          onOpenBusiness={(id) => {
            setOpenUserId(null);
            setOpenId(id);
          }}
          onDeleted={load}
        />
      )}
    </div>
  );
}
