import type { BusinessRow, PaymentRow } from "./types";
import { fmtDate, money } from "./format";

// Opens a printable receipt for one subscription payment; "Save as PDF" in
// the print dialog gives the PDF.
export function openReceipt(payment: PaymentRow, business: BusinessRow) {
  const w = window.open("", "_blank", "width=720,height=900");
  if (!w) return;
  const esc = (s: string | null | undefined) =>
    String(s ?? "").replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]!);
  const discount = Number(payment.discount_amount ?? 0);
  w.document.write(`<!doctype html><html><head><meta charset="utf-8"><title>EZBZ receipt ${esc(business.business_name)}</title>
<style>
  body { font-family: Arial, Helvetica, sans-serif; color: #0f172a; margin: 40px; }
  .brand { font-size: 22px; font-weight: 800; }
  .muted { color: #64748b; font-size: 13px; }
  h1 { font-size: 18px; margin: 24px 0 4px; }
  table { width: 100%; border-collapse: collapse; margin-top: 24px; }
  td { padding: 10px 0; border-bottom: 1px solid #e2e8f0; font-size: 14px; }
  td.r { text-align: right; }
  .total td { font-weight: 700; font-size: 16px; border-bottom: 0; }
  .paid { display: inline-block; margin-top: 24px; padding: 6px 12px; border: 2px solid #16a34a; color: #16a34a; border-radius: 6px; font-weight: 700; }
  @media print { button { display: none; } }
</style></head><body>
  <div class="brand">EZBZ</div>
  <div class="muted">Point of sale &amp; khata for your shop</div>
  <h1>Subscription receipt</h1>
  <div class="muted">Receipt no. ${esc(payment.id.slice(0, 8).toUpperCase())} · ${esc(fmtDate(payment.created_at))}</div>
  <table>
    <tr><td>Business</td><td class="r">${esc(business.business_name)}</td></tr>
    <tr><td>Owner</td><td class="r">${esc(business.owner_name ?? "—")}</td></tr>
    <tr><td>Period</td><td class="r">${payment.months} month${payment.months === 1 ? "" : "s"}, active until ${esc(fmtDate(payment.new_expiry_date))}</td></tr>
    <tr><td>Method</td><td class="r">${esc(payment.method ?? "—")}${payment.reference ? ` · ${esc(payment.reference)}` : ""}</td></tr>
    ${discount > 0 ? `<tr><td>Discount${payment.coupon_code ? ` (${esc(payment.coupon_code)})` : ""}</td><td class="r">- ${esc(money(discount))}</td></tr>` : ""}
    <tr class="total"><td>Amount paid</td><td class="r">${esc(money(payment.amount))}</td></tr>
  </table>
  <div class="paid">PAID</div>
  <p class="muted" style="margin-top:32px">Shukriya! Questions? WhatsApp EZBZ support.</p>
  <button onclick="window.print()" style="margin-top:16px;padding:8px 16px">Print / Save as PDF</button>
</body></html>`);
  w.document.close();
  w.focus();
}
