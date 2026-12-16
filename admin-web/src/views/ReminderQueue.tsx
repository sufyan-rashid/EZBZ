import { useState } from "react";
import type { BusinessRow } from "../lib/types";
import { whatsappLink } from "../lib/format";

// Sends the same kind of WhatsApp reminder to a list of businesses, one
// after another: the browser opens one chat at a time.
export function ReminderQueue({
  items,
  message,
  onClose,
}: {
  items: BusinessRow[];
  message: (r: BusinessRow) => string;
  onClose: () => void;
}) {
  const queue = items.filter((r) => whatsappLink(r.business_phone, "x"));
  const [index, setIndex] = useState(0);
  const current = queue[index];

  function sendCurrent() {
    const link = current && whatsappLink(current.business_phone, message(current));
    if (link) window.open(link, "_blank", "noreferrer");
    setIndex((i) => i + 1);
  }

  return (
    <div className="overlay" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <div className="card modal">
        <div className="card-head">
          <h2>Send reminders</h2>
          <span className="muted small fig">
            {Math.min(index, queue.length)} of {queue.length}
          </span>
        </div>
        {items.length > queue.length && (
          <p className="hint">{items.length - queue.length} without a phone number are skipped.</p>
        )}
        {current ? (
          <>
            <p>
              Next: {current.business_name} ({current.owner_name ?? "—"})
            </p>
            <pre className="message-preview">{message(current)}</pre>
            <div className="row-actions">
              <button className="btn primary" onClick={sendCurrent}>Open WhatsApp and go next</button>
              <button className="btn ghost" onClick={() => setIndex((i) => i + 1)}>Skip</button>
            </div>
          </>
        ) : (
          <p className="success">All done</p>
        )}
        <div className="modal-foot">
          <button className="btn ghost" onClick={onClose}>Close</button>
        </div>
      </div>
    </div>
  );
}
