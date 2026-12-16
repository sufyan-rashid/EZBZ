import { useEffect, useState, type FormEvent } from "react";
import { supabase } from "../lib/supabase";
import type { UserRow } from "../lib/types";
import { fmtDate, relDays } from "../lib/format";
import { DangerZone } from "./DangerZone";
import { Icon } from "./Icon";

type Props = {
  user: UserRow;
  onClose: () => void;
  onOpenBusiness: (businessId: string) => void;
  onDeleted: () => Promise<void> | void;
};

// Help someone back into their account: fix their email, or email them a
// password reset link.
function AccountHelp({ user, onSaved }: { user: UserRow; onSaved: () => Promise<void> | void }) {
  const [email, setEmail] = useState(user.email ?? "");
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [busy, setBusy] = useState(false);

  async function changeEmail(e: FormEvent) {
    e.preventDefault();
    if (!window.confirm(`Change login email to ${email}? They will log in with the new email from now on.`)) return;
    setBusy(true);
    const { error } = await supabase.rpc("admin_update_user_email", { p_user_id: user.user_id, p_email: email });
    setBusy(false);
    setMsg(error ? { ok: false, text: error.message.replace(/^[A-Z_]+:\s*/, "") } : { ok: true, text: "Email changed." });
    if (!error) await onSaved();
  }

  async function sendReset() {
    if (!user.email) return;
    setBusy(true);
    const { error } = await supabase.auth.resetPasswordForEmail(user.email, {
      redirectTo: "https://ezbz-ruby.vercel.app/reset-password",
    });
    setBusy(false);
    setMsg(error ? { ok: false, text: error.message } : { ok: true, text: `Password reset email sent to ${user.email}.` });
  }

  return (
    <section className="block">
      <h2>Account help</h2>
      <form className="form-grid" onSubmit={changeEmail}>
        <label className="full">
          Login email
          <input type="email" value={email} onChange={(e) => setEmail(e.target.value)} required />
        </label>
        <button className="btn" disabled={busy || email.trim().toLowerCase() === (user.email ?? "").toLowerCase()}>Change email</button>
        <button type="button" className="btn" disabled={busy || !user.email} onClick={sendReset}>Send password reset</button>
        {msg && <p className={`${msg.ok ? "success" : "error"} full`}>{msg.text}</p>}
      </form>
    </section>
  );
}

export function UserDrawer({ user, onClose, onOpenBusiness, onDeleted }: Props) {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);

  const ownerOf = user.businesses.filter((b) => b.role === "Owner");

  async function remove() {
    const { error } = await supabase.rpc("admin_delete_user", { p_user_id: user.user_id });
    if (error) throw new Error(error.message.replace(/^[A-Z_]+:\s*/, ""));
    onClose();
    await onDeleted();
  }

  return (
    <div className="overlay" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <aside className="drawer" role="dialog" aria-label={user.full_name ?? user.email ?? "User"}>
        <header className="drawer-head">
          <div>
            <h1>{user.full_name || "—"}</h1>
            <div className="drawer-sub">
              <span>{user.email}</span>
              {user.is_platform_admin && <span className="tag">Admin</span>}
            </div>
          </div>
          <button className="icon-btn" onClick={onClose} aria-label="Close">
            <Icon name="x" />
          </button>
        </header>

        <dl className="facts">
          <div className="fact">
            <dt>Joined</dt>
            <dd>
              {fmtDate(user.created_at)}
              <div className="muted small">{relDays(user.created_at)}</div>
            </dd>
          </div>
          <div className="fact">
            <dt>Last login</dt>
            <dd>
              {fmtDate(user.last_sign_in_at)}
              <div className="muted small">{relDays(user.last_sign_in_at)}</div>
            </dd>
          </div>
          <div className="fact">
            <dt>Email</dt>
            <dd>{user.email_confirmed ? "Confirmed" : "Not confirmed yet"}</dd>
          </div>
          <div className="fact">
            <dt>Access</dt>
            <dd>{user.is_platform_admin ? "EZBZ admin" : "App user"}</dd>
          </div>
          <div className="fact">
            <dt>App</dt>
            <dd>
              {user.app_version ? `v${user.app_version} · ${user.platform ?? ""}` : "Old version or never opened"}
              <div className="muted small">{user.last_seen_at ? `seen ${relDays(user.last_seen_at)}` : ""}</div>
            </dd>
          </div>
        </dl>

        <AccountHelp user={user} onSaved={onDeleted} />

        <section className="block">
          <h2>Businesses</h2>
          {user.businesses.length === 0 ? (
            <p className="muted">Not part of any business. They signed up but never created or joined one.</p>
          ) : (
            <ul className="rows">
              {user.businesses.map((b) => (
                <li key={b.business_id}>
                  <button className="row-main link" onClick={() => onOpenBusiness(b.business_id)}>
                    <span>{b.name}</span>
                    <span className="muted small">
                      {b.role} · since {fmtDate(b.joined_at)}
                    </span>
                  </button>
                </li>
              ))}
            </ul>
          )}
        </section>

        <DangerZone
          title="Delete user"
          confirmText={user.email ?? user.user_id}
          buttonLabel="Delete this user"
          warning={
            ownerOf.length > 0
              ? `They are an owner of ${ownerOf.map((b) => b.name).join(", ")}. Any business where they are the only owner is deleted too, with everything in it.`
              : undefined
          }
          description="Their login is removed and they are taken off every business. Sales and other records they made stay, without their name. This can't be undone."
          onConfirm={remove}
        />
      </aside>
    </div>
  );
}
