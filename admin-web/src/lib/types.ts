export type BusinessRow = {
  business_id: string;
  business_name: string;
  business_phone: string | null;
  category: string | null;
  created_at: string;
  owner_name: string | null;
  owner_email: string | null;
  plan: string | null;
  status: string | null;
  amount: number | null;
  max_users: number | null;
  start_date: string | null;
  expiry_date: string | null;
  member_count: number;
  order_count: number;
  orders_last_30d: number;
  last_order_at: string | null;
  total_paid: number;
  last_payment_at: string | null;
};

export type PaymentRow = {
  id: string;
  business_id: string;
  business_name: string;
  amount: number;
  months: number;
  method: string | null;
  reference: string | null;
  new_expiry_date: string;
  created_at: string;
  coupon_code?: string | null;
  discount_amount?: number | null;
};

export type UserBusiness = { business_id: string; name: string; role: string; joined_at: string };

export type UserRow = {
  user_id: string;
  email: string | null;
  full_name: string | null;
  created_at: string;
  last_sign_in_at: string | null;
  email_confirmed: boolean;
  is_platform_admin: boolean;
  businesses: UserBusiness[];
  app_version: string | null;
  platform: string | null;
  last_seen_at: string | null;
};

export type Announcement = { id: string; title: string; body: string | null; active: boolean; expires_at: string | null; created_at: string };
export type Coupon = {
  code: string;
  percent_off: number | null;
  amount_off: number | null;
  max_uses: number | null;
  used_count: number;
  expires_at: string | null;
  active: boolean;
  note: string | null;
};
export type PlanPreset = { id: string; name: string; seats: number; price: number; modules: string[] | null };
// A part of the app a shop pays for, with its monthly price.
export type ModulePrice = { key: string; name: string; price: number; sort: number };
export type BusinessDetail = {
  products: number;
  low_stock: number;
  customers: number;
  suppliers: number;
  sales_30d: number;
  sales_all: number;
  returns_30d: number;
  expenses_30d: number;
  receivables: number;
  purchases_30d: number;
  recent_orders: { order_number: string; total: number; status: string; created_at: string; customer: string | null }[];
};
export type UsageStats = {
  daily: { day: string; businesses: number; orders: number }[];
  businesses: number;
  active_7d: number;
  active_30d: number;
  ever_paid: number;
  paying_now: number;
  trial_now: number;
  churned: number;
  trial_lapsed: number;
};
