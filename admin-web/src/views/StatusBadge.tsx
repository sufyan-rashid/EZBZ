import { STATUS_LABEL, type Status } from "../lib/format";

// A small dot in the status color, then the word.
export function StatusBadge({ status }: { status: Status }) {
  return <span className={`status ${status}`}>{STATUS_LABEL[status]}</span>;
}
