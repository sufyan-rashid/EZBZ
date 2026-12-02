import { useMemo, useState } from "react";
import type { UserRow } from "../lib/types";
import { fmtDate, relDays } from "../lib/format";
import { downloadCsv } from "../lib/csv";

const FILTERS = ["all", "owners", "staff", "none"] as const;
type Filter = (typeof FILTERS)[number];
const FILTER_LABEL: Record<Filter, string> = {
  all: "All",
  owners: "Owners",
  staff: "Staff",
  none: "No business",
};

function matches(u: UserRow, f: Filter) {
  if (f === "all") return true;
  if (f === "none") return u.businesses.length === 0;
  if (f === "owners") return u.businesses.some((b) => b.role === "Owner");
  return u.businesses.some((b) => b.role !== "Owner");
}

export function Users({ users, onOpen }: { users: UserRow[]; onOpen: (userId: string) => void }) {
  const [query, setQuery] = useState("");
  const [filter, setFilter] = useState<Filter>("all");

  const visible = useMemo(() => {
    const q = query.trim().toLowerCase();
    return users.filter(
      (u) =>
        matches(u, filter) &&
        (!q ||
          [u.full_name, u.email, ...u.businesses.map((b) => b.name)].some((v) => (v ?? "").toLowerCase().includes(q))),
    );
  }, [users, query, filter]);

  return (
    <section className="card section">
      <div className="toolbar">
        <div className="toolbar-row">
          <span className="muted small">{visible.length} shown</span>
          <button
            className="btn small"
            onClick={() =>
              downloadCsv(
                "ezbz-users.csv",
                ["Name", "Email", "Businesses", "App version", "Platform", "Last seen", "Joined"],
                visible.map((u) => [
                  u.full_name, u.email, u.businesses.map((b) => `${b.name} (${b.role})`).join("; "),
                  u.app_version, u.platform, u.last_seen_at?.slice(0, 10), u.created_at.slice(0, 10),
                ]),
              )
            }
          >
            Export CSV
          </button>
        </div>
        <input
          className="search"
          placeholder="Search name, email or business"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
        />
        <div className="chips">
          {FILTERS.map((f) => (
            <button key={f} className={`chip${filter === f ? " active" : ""}`} onClick={() => setFilter(f)}>
              {FILTER_LABEL[f]} <span>{users.filter((u) => matches(u, f)).length}</span>
            </button>
          ))}
        </div>
      </div>

      {visible.length === 0 ? (
        <p className="muted">No users match.</p>
      ) : (
        <table className="table">
          <thead>
            <tr>
              <th>User</th>
              <th>Businesses</th>
              <th>Joined</th>
              <th>Last login</th>
              <th>App</th>
            </tr>
          </thead>
          <tbody>
            {visible.map((u) => (
              <tr
                key={u.user_id}
                onClick={() => onOpen(u.user_id)}
                tabIndex={0}
                onKeyDown={(e) => e.key === "Enter" && onOpen(u.user_id)}
              >
                <td data-label="User">
                  <strong>{u.full_name || "—"}</strong>
                  {u.is_platform_admin && <span className="badge pending" style={{ marginLeft: 6 }}>Admin</span>}
                  <div className="muted small">
                    {u.email}
                    {!u.email_confirmed && " · email not confirmed"}
                  </div>
                </td>
                <td data-label="Businesses">
                  {u.businesses.length === 0 ? (
                    <span className="muted">None</span>
                  ) : (
                    <div className="chips">
                      {u.businesses.map((b) => (
                        <span key={b.business_id} className="chip static">
                          {b.name} <span>{b.role}</span>
                        </span>
                      ))}
                    </div>
                  )}
                </td>
                <td data-label="Joined">
                  {fmtDate(u.created_at)}
                  <div className="muted small">{relDays(u.created_at)}</div>
                </td>
                <td data-label="Last login">
                  {fmtDate(u.last_sign_in_at)}
                  <div className="muted small">{relDays(u.last_sign_in_at)}</div>
                </td>
                <td data-label="App">
                  {u.app_version ? `v${u.app_version}` : <span className="muted">Old / unknown</span>}
                  <div className="muted small">{u.platform ?? ""}</div>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </section>
  );
}
