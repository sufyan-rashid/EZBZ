import { useState, type FormEvent } from "react";

// A delete that can't be undone: the admin types the name to confirm.
export function DangerZone({
  title,
  description,
  warning,
  confirmText,
  buttonLabel,
  onConfirm,
}: {
  title: string;
  description: string;
  warning?: string;
  confirmText: string;
  buttonLabel: string;
  onConfirm: () => Promise<void>;
}) {
  const [typed, setTyped] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const ready = typed.trim().toLowerCase() === confirmText.trim().toLowerCase();

  async function submit(e: FormEvent) {
    e.preventDefault();
    if (!ready || busy) return;
    setBusy(true);
    setError("");
    try {
      await onConfirm();
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
      setBusy(false);
    }
  }

  return (
    <details className="drawer-section danger-zone">
      <summary>{title}</summary>
      <p className="muted">{description}</p>
      {warning && <p className="error">{warning}</p>}
      <form onSubmit={submit} className="form-grid">
        <label className="full">
          Type <strong>{confirmText}</strong> to confirm
          <input value={typed} onChange={(e) => setTyped(e.target.value)} autoComplete="off" />
        </label>
        {error && <p className="error full">{error}</p>}
        <button className="btn danger full" disabled={!ready || busy}>
          {busy ? "Deleting…" : buttonLabel}
        </button>
      </form>
    </details>
  );
}
