// Turns raw server, database and network errors into messages a shopkeeper
// can act on. showAlert runs every message through this, so screens can keep
// passing error.message straight in.

let subscriptionActive = true;

// Kept in step by SubscriptionProvider, so a "permission" error that really
// comes from an expired plan says so.
export function setSubscriptionActiveForErrors(active: boolean) {
  subscriptionActive = active;
}

// Our database functions start friendly errors with a CODE: prefix.
const CODED = /^[A-Z_]{4,}:\s*/;

const RULES: [RegExp, string | (() => string)][] = [
  [/Failed to fetch|Network request failed|NetworkError|network error|ERR_INTERNET|timed out|ECONNRESET/i,
    "Couldn't reach the server. Check the internet connection and try again."],
  [/JWT expired|invalid JWT|refresh token|session.*(missing|expired)|Auth session missing/i,
    "Your session has ended. Please log in again."],
  [/Invalid login credentials/i, "The email or password is wrong."],
  [/User already registered|already been registered/i, "An account with this email already exists. Log in instead."],
  [/Password should be at least/i, "Use a password of at least 6 characters."],
  [/stock_quantity_check|negative stock|Not enough stock/i, "There isn't enough stock for this."],
  [/duplicate key value.*(sku|products)/i, "Another product already uses this SKU."],
  [/duplicate key value.*(phone|customers)/i, "A customer with these details already exists."],
  [/duplicate key value/i, "This already exists."],
  [/violates foreign key constraint/i, "This is still used by other records, so it can't be removed."],
  [/User limit reached/i, "All seats on your plan are in use. Contact EZBZ to add more seats."],
  [/permission denied|row-level security/i, () =>
    subscriptionActive
      ? "You don't have permission to do this. Ask the shop owner to give you access."
      : "Your subscription has ended, so changes can't be saved. Renew it to continue."],
  [/Walk-in orders must be paid in full/i,
    "Walk-in sales must be paid in full. Select a customer to sell on udhaar."],
  [/Amount exceeds the outstanding balance of ([\d.]+)/i, "The amount is more than what the customer owes."],
];

export function friendlyMessage(message?: string | null): string | undefined {
  if (!message) return message ?? undefined;
  // Quantities come from the database as "9.000" or "2.500": show 9 and 2.5.
  if (CODED.test(message))
    return message
      .replace(CODED, "")
      .replace(/(\d)\.0+(?!\d)/g, "$1")
      .replace(/(\d\.\d*?[1-9])0+(?!\d)/g, "$1");
  // The server says "You do not have permission to ..." both when access is
  // missing and when the plan has expired; only the second needs renewing.
  if (/^You do not have permission/i.test(message) && !subscriptionActive) {
    return "Your subscription has ended, so changes can't be saved. Renew it to continue.";
  }
  for (const [pattern, friendly] of RULES) {
    if (pattern.test(message)) return typeof friendly === "function" ? friendly() : friendly;
  }
  // Postgres internals read like gibberish to shop staff.
  if (/syntax error|column .* does not exist|relation .* does not exist|PGRST\d+|invalid input syntax/i.test(message)) {
    return "Something went wrong. Please try again, and contact EZBZ support if it keeps happening.";
  }
  return message;
}
