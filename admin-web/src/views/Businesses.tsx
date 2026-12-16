import { useMemo, useState } from "react";
import { downloadCsv } from "../lib/csv";
import type { BusinessRow } from "../lib/types";
import { effectiveStatus, fmtDate, money, relDays, STATUS_LABEL, type Status } from "../lib/format";
import { StatusBadge } from "./StatusBadge";
import { Icon } from "./Icon";

const FILTERS: (Status | "all")[] = ["all", "active", "trial", "expired", "suspended", "cancelled", "pending"];

export function Businesses({ rows, onOpen }: { rows: BusinessRow[]; onOpen: (id: string) => void }) {
  const [query, setQuery] = useState("");
  const [filter, setFilter] = useState<Status | "all">("all");

  const withStatus = useMemo(() => rows.map((r) => ({ row: r, status: effectiveStatus(r.status, r.expiry_date) })), [rows]);

  const visible = useMemo(() => {
    const q = query.trim().toLowerCase();
    return withStatus.filter(({ row, status }) => {
      if (filter !== "all" && status !== filter) return false;
      if (!q) return true;
      return [row.business_name, row.owner_name, row.owner_email, row.business_phone, row.category].some((v) =>
        v?.toLowerCase().includes(q),
      );
    });
  }, [withStatus, query, filter]);

  const counts = (f: Status | "all") => (f === "all" ? withStatus.length : withStatus.filter((x) => x.status === f).length);

  return (
    <section className="card flush">
      <div className="toolbar">
        <label className="search">
          <Icon name="search" />
          <input placeholder="Search" aria-label="Search business, owner, email or phone" value={query} onChange={(e) => setQuery(e.target.value)} />
        </label>
        <div className="seg">
          {FILTERS.filter((f) => f === "all" || f === filter || counts(f) > 0).map((f) => (
            <button key={f} className={filter === f ? "on" : ""} onClick={() => setFilter(f)}>
              {f === "all" ? "All" : STATUS_LABEL[f]} <span className="count">{counts(f)}</span>
            </button>
          ))}
        </div>
        <button
          className="btn sm ghost push"
          onClick={() =>
            downloadCsv(
              "ezbz-businesses.csv",
              ["Business", "Phone", "Owner", "Owner email", "Status", "Expires", "Price/month", "Users", "Seats", "Orders 30d", "Total paid", "Joined"],
              visible.map(({ row, status }) => [
                row.business_name, row.business_phone, row.owner_name, row.owner_email, status, row.expiry_date?.slice(0, 10),
                row.amount, row.member_count, row.max_users, row.orders_last_30d, row.total_paid, row.created_at.slice(0, 10),
              ]),
            )
          }
        >
          <Icon name="download" /> Export
        </button>
      </div>

      {visible.length === 0 ? (
        <p className="empty">No businesses match</p>
      ) : (
        <table className="table">
          <thead>
            <tr>
              <th>Business</th>
              <th>Owner</th>
              <th>Status</th>
              <th>Ends</th>
              <th className="num">Pays / month</th>
              <th className="num">Users</th>
              <th className="num">Orders, 30 days</th>
              <th className="num">Paid in total</th>
            </tr>
          </thead>
          <tbody>
            {visible.map(({ row, status }) => (
              <tr key={row.business_id} onClick={() => onOpen(row.business_id)} tabIndex={0} onKeyDown={(e) => e.key === "Enter" && onOpen(row.business_id)}>
                <td data-label="Business">
                  <div>{row.business_name}</div>
                  {row.category && <div className="muted small">{row.category}</div>}
                </td>
                <td data-label="Owner">
                  <div>{row.owner_name ?? "—"}</div>
                  <div className="muted small">{row.owner_email}</div>
                </td>
                <td data-label="Status"><StatusBadge status={status} /></td>
                <td data-label="Ends">
                  <div>{fmtDate(row.expiry_date)}</div>
                  <div className="muted small">{relDays(row.expiry_date)}</div>
                </td>
                <td data-label="Pays / month" className="num">{money(row.amount)}</td>
                <td data-label="Users" className="num">{row.member_count} / {row.max_users ?? "—"}</td>
                <td data-label="Orders, 30 days" className="num">{row.orders_last_30d}</td>
                <td data-label="Paid in total" className="num">{money(row.total_paid)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </section>
  );
}
