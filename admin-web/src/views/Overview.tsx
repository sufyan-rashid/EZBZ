import { useMemo, useState } from "react";
import { RevenueChart, UsagePanel } from "./Insights";
import { ReminderQueue } from "./ReminderQueue";
import type { BusinessRow, PaymentRow } from "../lib/types";
import { daysSince, daysUntil, effectiveStatus, fmtDate, isThisMonth, money, relDays, whatsappLink } from "../lib/format";
import { StatusBadge } from "./StatusBadge";
import { Icon } from "./Icon";

const PAY = "EasyPaisa/JazzCash 0300-2778713 (Sufiyan Rashid)";

type Props = {
  rows: BusinessRow[];
  payments: PaymentRow[];
  onOpen: (businessId: string) => void;
};

type Item = { row: BusinessRow; status: ReturnType<typeof effectiveStatus> };

type List = {
  key: string;
  label: string;
  empty: string;
  items: Item[];
  when: (r: BusinessRow) => string;
  message: (r: BusinessRow) => string;
};

export function Overview({ rows, payments, onOpen }: Props) {
  const s = useMemo(() => {
    const withStatus = rows.map((r) => ({ row: r, status: effectiveStatus(r.status, r.expiry_date) }));
    const count = (st: string) => withStatus.filter((x) => x.status === st).length;
    const active = withStatus.filter((x) => x.status === "active");
    return {
      total: rows.length,
      active: active.length,
      trial: count("trial"),
      lapsed: count("expired") + count("cancelled") + count("pending"),
      mrr: active.reduce((sum, x) => sum + Number(x.row.amount ?? 0), 0),
      thisMonth: payments.filter((p) => isThisMonth(p.created_at)).reduce((sum, p) => sum + Number(p.amount), 0),
      lastMonth: payments.filter((p) => isThisMonth(p.created_at, -1)).reduce((sum, p) => sum + Number(p.amount), 0),
      allTime: payments.reduce((sum, p) => sum + Number(p.amount), 0),
      expiringSoon: withStatus
        .filter((x) => (x.status === "active" || x.status === "trial") && x.row.expiry_date && daysUntil(x.row.expiry_date) <= 7)
        .sort((a, b) => a.row.expiry_date!.localeCompare(b.row.expiry_date!)),
      recentlyExpired: withStatus
        .filter((x) => x.status === "expired" && x.row.expiry_date && daysSince(x.row.expiry_date) <= 30)
        .sort((a, b) => b.row.expiry_date!.localeCompare(a.row.expiry_date!)),
      idlePaying: withStatus.filter((x) => (x.status === "active" || x.status === "trial") && Number(x.row.orders_last_30d) === 0),
      newSignups: withStatus.filter((x) => daysSince(x.row.created_at) <= 7),
    };
  }, [rows, payments]);

  const lists: List[] = [
    {
      key: "expiring",
      label: "Ending in 7 days",
      empty: "Nobody is about to run out",
      items: s.expiringSoon,
      when: (r) => `Ends ${relDays(r.expiry_date)}, ${fmtDate(r.expiry_date)}`,
      message: (r) =>
        `Assalam o Alaikum! Aap ki EZBZ subscription (${r.business_name}) ${fmtDate(r.expiry_date)} ko khatam ho rahi hai. Renew karne ke liye ${PAY} pe payment bhej ke TID is number pe bhej dein.`,
    },
    {
      key: "expired",
      label: "Ended, last 30 days",
      empty: "No shop ran out in the last 30 days",
      items: s.recentlyExpired,
      when: (r) => `Ended ${relDays(r.expiry_date)}`,
      message: (r) =>
        `Assalam o Alaikum! Aap ki EZBZ subscription (${r.business_name}) khatam ho chuki hai. Aap ka data mehfooz hai. Renew karne ke liye ${PAY} pe payment bhej ke TID is number pe bhej dein.`,
    },
    {
      key: "idle",
      label: "No sales in 30 days",
      empty: "Every subscribed shop is selling",
      items: s.idlePaying,
      when: (r) => (r.last_order_at ? `Last sale ${relDays(r.last_order_at)}` : "No sales yet"),
      message: (r) =>
        `Assalam o Alaikum! EZBZ (${r.business_name}) istemal karne mein koi mushkil to nahi? Hum setup mein madad kar sakte hain.`,
    },
    {
      key: "new",
      label: "New this week",
      empty: "No new sign-ups this week",
      items: s.newSignups,
      when: (r) => `Joined ${relDays(r.created_at)}`,
      message: (r) =>
        `Assalam o Alaikum! EZBZ join karne ka shukriya (${r.business_name}). Koi sawal ho to isi number pe message karein.`,
    },
  ];

  const diff = s.thisMonth - s.lastMonth;

  return (
    <>
      <section className="stats">
        <Stat
          label="Collected this month"
          value={money(s.thisMonth)}
          hint={s.lastMonth || s.thisMonth ? `${diff >= 0 ? "+" : "−"}${money(Math.abs(diff))} vs last month` : "Nothing yet"}
        />
        <Stat label="Monthly recurring" value={money(s.mrr)} hint={`From ${s.active} paying ${s.active === 1 ? "shop" : "shops"}`} />
        <Stat label="Collected in total" value={money(s.allTime)} hint={`${payments.length} payments`} />
        <Stat label="Businesses" value={String(s.total)} hint={`${s.active} paying · ${s.trial} on trial · ${s.lapsed} lapsed`} />
      </section>

      <div className="split">
        <RevenueChart payments={payments} />
        <UsagePanel />
      </div>

      <FollowUps lists={lists} onOpen={onOpen} />
    </>
  );
}

function Stat({ label, value, hint }: { label: string; value: string; hint: string }) {
  return (
    <div className="stat card">
      <div className="stat-label">{label}</div>
      <div className="stat-value">{value}</div>
      <div className="stat-hint">{hint}</div>
    </div>
  );
}

// The four follow-up lists in one card: pick a list, then message each shop.
function FollowUps({ lists, onOpen }: { lists: List[]; onOpen: (id: string) => void }) {
  const firstWithItems = lists.find((l) => l.items.length > 0)?.key ?? lists[0].key;
  const [key, setKey] = useState(firstWithItems);
  const [queueOpen, setQueueOpen] = useState(false);
  const list = lists.find((l) => l.key === key) ?? lists[0];

  return (
    <section className="card">
      <div className="card-head">
        <h2>Follow up</h2>
        {list.items.length > 1 && (
          <button className="btn sm" onClick={() => setQueueOpen(true)}>
            <Icon name="chat" /> Message all {list.items.length}
          </button>
        )}
      </div>
      <div className="seg" role="tablist">
        {lists.map((l) => (
          <button key={l.key} role="tab" aria-selected={key === l.key} className={key === l.key ? "on" : ""} onClick={() => setKey(l.key)}>
            {l.label} <span className="count">{l.items.length}</span>
          </button>
        ))}
      </div>
      {queueOpen && (
        <ReminderQueue items={list.items.map((x) => x.row)} message={list.message} onClose={() => setQueueOpen(false)} />
      )}
      {list.items.length === 0 ? (
        <p className="empty">{list.empty}</p>
      ) : (
        <ul className="rows">
          {list.items.map(({ row, status }) => {
            const wa = whatsappLink(row.business_phone, list.message(row));
            return (
              <li key={row.business_id}>
                <button className="row-main link" onClick={() => onOpen(row.business_id)}>
                  <span>{row.business_name}</span>
                  <span className="muted small">
                    {row.owner_name ?? "—"} · {list.when(row)}
                  </span>
                </button>
                <StatusBadge status={status} />
                {wa ? (
                  <a className="btn sm" href={wa} target="_blank" rel="noreferrer">
                    <Icon name="chat" /> WhatsApp
                  </a>
                ) : (
                  <span className="muted small no-phone" title="Business has no phone number saved">
                    No phone
                  </span>
                )}
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}
