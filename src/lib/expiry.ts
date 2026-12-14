// Expiry dates as shopkeepers read them off a medicine box: "06/27",
// "06/2027" or a full "15/06/2027". A month-only date means the end of that
// month. Stored as YYYY-MM-DD.

const pad = (n: number) => String(n).padStart(2, "0");

export function parseExpiry(text: string): string | null {
  const parts = text.trim().split(/[\/\-. ]+/).filter(Boolean).map(Number);
  if (parts.some((n) => !Number.isInteger(n))) return null;
  let day: number | null = null;
  let month: number;
  let year: number;
  if (parts.length === 2) [month, year] = parts;
  else if (parts.length === 3) [day, month, year] = parts;
  else return null;
  if (year < 100) year += 2000;
  if (month < 1 || month > 12 || year < 2000 || year > 2100) return null;
  const lastDay = new Date(year, month, 0).getDate();
  if (day == null) day = lastDay;
  if (day < 1 || day > lastDay) return null;
  return `${year}-${pad(month)}-${pad(day)}`;
}

// "06/2027" for an end-of-month date, else "15/06/2027".
export function formatExpiry(iso: string): string {
  const [y, m, d] = iso.slice(0, 10).split("-").map(Number);
  const lastDay = new Date(y, m, 0).getDate();
  return d === lastDay ? `${pad(m)}/${y}` : `${pad(d)}/${pad(m)}/${y}`;
}

export function daysLeft(iso: string, today = new Date()): number {
  const [y, m, d] = iso.slice(0, 10).split("-").map(Number);
  const start = new Date(today.getFullYear(), today.getMonth(), today.getDate());
  return Math.round((new Date(y, m - 1, d).getTime() - start.getTime()) / 86400000);
}

// "Expired 3 days ago", "Expires today", "12 days left", "5 months left".
export function expiryLabel(iso: string): string {
  const n = daysLeft(iso);
  if (n < 0) return `Expired ${-n} days ago`;
  if (n === 0) return "Expires today";
  if (n < 60) return `${n} days left`;
  return `${Math.round(n / 30)} months left`;
}

export type BatchRow = {
  id: string;
  product_id: string;
  product_name: string;
  unit_type: string;
  unit: string | null;
  pack_size: number | null;
  batch_no: string | null;
  expiry_date: string;
  quantity: number;
  remaining: number;
};
