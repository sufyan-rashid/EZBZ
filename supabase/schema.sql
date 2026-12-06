-- EZBZ database schema snapshot (public schema + storage policies).

-- Generated from the live database; recreates the schema on an empty Supabase project.

-- ===== Tables =====

create table public.active_sessions (
  user_id uuid not null,
  session_id text not null,
  device_name text,
  updated_at timestamp with time zone default now() not null
);

create table public.business_invitations (
  id uuid default gen_random_uuid() not null,
  business_id uuid not null,
  email text not null,
  role text default 'Team Member'::text,
  permissions jsonb default '{}'::jsonb not null,
  status text default 'pending'::text not null,
  invited_by uuid,
  created_at timestamp with time zone default now() not null,
  accepted_at timestamp with time zone
);

create table public.business_members (
  id uuid default gen_random_uuid() not null,
  business_id uuid not null,
  user_id uuid not null,
  role text default 'Team Member'::text not null,
  permissions jsonb default '{}'::jsonb not null,
  created_at timestamp with time zone default now() not null
);

create table public.businesses (
  id uuid default gen_random_uuid() not null,
  name text not null,
  category text,
  phone text,
  address text,
  currency text default 'PKR'::text not null,
  created_at timestamp with time zone default now() not null,
  updated_at timestamp with time zone default now() not null,
  logo_url text,
  next_order_number integer default 1 not null,
  next_return_number integer default 1 not null
);

create table public.customer_payments (
  id uuid default gen_random_uuid() not null,
  business_id uuid not null,
  customer_id uuid not null,
  amount numeric(10,2) not null,
  payment_method text default 'cash'::text not null,
  notes text,
  created_at timestamp with time zone default now() not null,
  created_by uuid
);

create table public.customers (
  id uuid default gen_random_uuid() not null,
  business_id uuid not null,
  name text not null,
  phone text,
  email text,
  address text,
  notes text,
  created_at timestamp with time zone default now() not null,
  updated_at timestamp with time zone default now() not null
);

create table public.expenses (
  id uuid default gen_random_uuid() not null,
  business_id uuid not null,
  title text not null,
  category text not null,
  amount numeric(10,2) not null,
  date date default CURRENT_DATE not null,
  notes text,
  created_at timestamp with time zone default now() not null,
  updated_at timestamp with time zone default now() not null
);

create table public.inventory_transactions (
  id uuid default gen_random_uuid() not null,
  business_id uuid not null,
  product_id uuid not null,
  type text not null,
  quantity numeric(10,3) not null,
  previous_quantity numeric(10,3) not null,
  new_quantity numeric(10,3) not null,
  reason text,
  reference_type text,
  reference_id uuid,
  created_at timestamp with time zone default now() not null,
  created_by uuid,
  unit_cost numeric(12,4)
);

create table public.order_items (
  id uuid default gen_random_uuid() not null,
  order_id uuid not null,
  product_id uuid not null,
  quantity numeric(10,3) not null,
  unit_price numeric(10,2) not null,
  unit_cost numeric(12,4) not null,
  subtotal numeric(10,2) not null,
  returned_quantity numeric(10,3) default 0 not null
);

create table public.order_payments (
  id uuid default gen_random_uuid() not null,
  business_id uuid not null,
  order_id uuid not null,
  customer_id uuid,
  amount numeric(10,2) not null,
  payment_method text default 'cash'::text not null,
  received_at timestamp with time zone default now() not null,
  received_by uuid,
  created_at timestamp with time zone default now() not null
);

create table public.orders (
  id uuid default gen_random_uuid() not null,
  business_id uuid not null,
  customer_id uuid,
  order_number text not null,
  status text default 'completed'::text not null,
  subtotal numeric(10,2) default 0 not null,
  discount_type text default 'flat'::text not null,
  discount_value numeric(10,2) default 0 not null,
  discount numeric(10,2) default 0 not null,
  total numeric(10,2) default 0 not null,
  amount_paid numeric(10,2) default 0 not null,
  payment_method text default 'cash'::text not null,
  notes text,
  created_at timestamp with time zone default now() not null,
  updated_at timestamp with time zone default now() not null,
  created_by uuid,
  cancelled_by uuid,
  credited_amount numeric(12,2) default 0 not null
);

create table public.product_categories (
  id uuid default gen_random_uuid() not null,
  business_id uuid not null,
  name text not null,
  created_at timestamp with time zone default now() not null
);

create table public.products (
  id uuid default gen_random_uuid() not null,
  business_id uuid not null,
  category_id uuid,
  name text not null,
  sku text,
  selling_price numeric(10,2) not null,
  cost_price numeric(12,4) not null,
  stock_quantity numeric(10,3) default 0 not null,
  low_stock_threshold numeric(10,3) default 5 not null,
  unit text,
  description text,
  is_active boolean default true not null,
  created_at timestamp with time zone default now() not null,
  updated_at timestamp with time zone default now() not null,
  unit_type text default 'each'::text not null,
  pack_size numeric(10,3),
  pack_price numeric(10,2)
);

create table public.profiles (
  id uuid not null,
  full_name text not null,
  is_platform_admin boolean default false not null,
  created_at timestamp with time zone default now() not null,
  updated_at timestamp with time zone default now() not null
);

create table public.refunds (
  id uuid default gen_random_uuid() not null,
  business_id uuid not null,
  return_id uuid,
  order_id uuid,
  customer_id uuid,
  amount numeric(12,2) not null,
  payment_method text default 'cash'::text not null,
  reason text not null,
  refunded_at timestamp with time zone default now() not null,
  refunded_by uuid
);

create table public.return_credit_allocations (
  id uuid default gen_random_uuid() not null,
  business_id uuid not null,
  return_id uuid not null,
  order_id uuid not null,
  amount numeric(12,2) not null,
  created_at timestamp with time zone default now() not null
);

create table public.return_items (
  id uuid default gen_random_uuid() not null,
  return_id uuid not null,
  product_id uuid not null,
  order_item_id uuid,
  quantity numeric(10,3) not null,
  unit_price numeric(10,2) not null,
  unit_cost numeric(10,2) default 0 not null,
  subtotal numeric(10,2) not null
);

create table public.returns (
  id uuid default gen_random_uuid() not null,
  business_id uuid not null,
  customer_id uuid,
  return_number text not null,
  gross_amount numeric(10,2) default 0 not null,
  deduction_type text default 'flat'::text not null,
  deduction_value numeric(10,2) default 0 not null,
  deduction_amount numeric(10,2) default 0 not null,
  net_amount numeric(10,2) default 0 not null,
  notes text,
  created_at timestamp with time zone default now() not null,
  created_by uuid,
  credit_applied numeric(12,2) default 0 not null,
  cash_refunded numeric(12,2) default 0 not null,
  refund_method text default 'cash'::text not null,
  no_receipt_amount numeric(12,2) default 0 not null
);

create table public.subscriptions (
  id uuid default gen_random_uuid() not null,
  business_id uuid not null,
  plan text default 'monthly'::text not null,
  status text default 'pending'::text not null,
  amount numeric(10,2) default 0 not null,
  currency text default 'PKR'::text not null,
  start_date timestamp with time zone,
  expiry_date timestamp with time zone,
  max_users integer default 2 not null,
  created_at timestamp with time zone default now() not null,
  updated_at timestamp with time zone default now() not null
);

-- ===== Constraints =====

alter table public.active_sessions add constraint active_sessions_pkey PRIMARY KEY (user_id);
alter table public.business_invitations add constraint business_invitations_pkey PRIMARY KEY (id);
alter table public.business_members add constraint business_members_pkey PRIMARY KEY (id);
alter table public.businesses add constraint businesses_pkey PRIMARY KEY (id);
alter table public.customer_payments add constraint customer_payments_pkey PRIMARY KEY (id);
alter table public.customers add constraint customers_pkey PRIMARY KEY (id);
alter table public.expenses add constraint expenses_pkey PRIMARY KEY (id);
alter table public.inventory_transactions add constraint inventory_transactions_pkey PRIMARY KEY (id);
alter table public.order_items add constraint order_items_pkey PRIMARY KEY (id);
alter table public.order_payments add constraint order_payments_pkey PRIMARY KEY (id);
alter table public.orders add constraint orders_pkey PRIMARY KEY (id);
alter table public.product_categories add constraint product_categories_pkey PRIMARY KEY (id);
alter table public.products add constraint products_pkey PRIMARY KEY (id);
alter table public.profiles add constraint profiles_pkey PRIMARY KEY (id);
alter table public.refunds add constraint refunds_pkey PRIMARY KEY (id);
alter table public.return_credit_allocations add constraint return_credit_allocations_pkey PRIMARY KEY (id);
alter table public.return_items add constraint return_items_pkey PRIMARY KEY (id);
alter table public.returns add constraint returns_pkey PRIMARY KEY (id);
alter table public.subscriptions add constraint subscriptions_pkey PRIMARY KEY (id);
alter table public.business_members add constraint business_members_business_id_user_id_key UNIQUE (business_id, user_id);
alter table public.orders add constraint orders_business_id_order_number_key UNIQUE (business_id, order_number);
alter table public.returns add constraint returns_business_id_return_number_key UNIQUE (business_id, return_number);
alter table public.business_invitations add constraint business_invitations_status_check CHECK ((status = ANY (ARRAY['pending'::text, 'accepted'::text, 'revoked'::text])));
alter table public.customer_payments add constraint customer_payments_amount_check CHECK ((amount > (0)::numeric));
alter table public.customer_payments add constraint customer_payments_payment_method_check CHECK ((payment_method = ANY (ARRAY['cash'::text, 'card'::text, 'bank'::text, 'online'::text, 'other'::text])));
alter table public.expenses add constraint expenses_amount_check CHECK ((amount > (0)::numeric));
alter table public.order_items add constraint order_items_quantity_check CHECK ((quantity > (0)::numeric));
alter table public.order_payments add constraint order_payments_amount_check CHECK ((amount > (0)::numeric));
alter table public.orders add constraint orders_discount_type_check CHECK ((discount_type = ANY (ARRAY['flat'::text, 'percentage'::text])));
alter table public.orders add constraint orders_payment_method_check CHECK ((payment_method = ANY (ARRAY['cash'::text, 'card'::text, 'bank'::text, 'online'::text, 'other'::text])));
alter table public.products add constraint products_cost_price_check CHECK ((cost_price >= (0)::numeric));
alter table public.products add constraint products_selling_price_check CHECK ((selling_price >= (0)::numeric));
alter table public.products add constraint products_stock_quantity_check CHECK ((stock_quantity >= (0)::numeric));
alter table public.products add constraint products_unit_type_check CHECK ((unit_type = ANY (ARRAY['each'::text, 'weight'::text, 'pack'::text])));
alter table public.refunds add constraint refunds_amount_check CHECK ((amount > (0)::numeric));
alter table public.refunds add constraint refunds_reason_check CHECK ((reason = ANY (ARRAY['return'::text, 'order_cancelled'::text])));
alter table public.return_credit_allocations add constraint return_credit_allocations_amount_check CHECK ((amount > (0)::numeric));
alter table public.return_items add constraint return_items_quantity_check CHECK ((quantity > (0)::numeric));
alter table public.returns add constraint returns_deduction_type_check CHECK ((deduction_type = ANY (ARRAY['flat'::text, 'percentage'::text])));
alter table public.active_sessions add constraint active_sessions_user_id_fkey FOREIGN KEY (user_id) REFERENCES auth.users(id) ON DELETE CASCADE;
alter table public.business_invitations add constraint business_invitations_business_id_fkey FOREIGN KEY (business_id) REFERENCES businesses(id) ON DELETE CASCADE;
alter table public.business_invitations add constraint business_invitations_invited_by_fkey FOREIGN KEY (invited_by) REFERENCES profiles(id);
alter table public.business_members add constraint business_members_business_id_fkey FOREIGN KEY (business_id) REFERENCES businesses(id) ON DELETE CASCADE;
alter table public.business_members add constraint business_members_user_id_fkey FOREIGN KEY (user_id) REFERENCES profiles(id) ON DELETE CASCADE;
alter table public.customer_payments add constraint customer_payments_business_id_fkey FOREIGN KEY (business_id) REFERENCES businesses(id) ON DELETE CASCADE;
alter table public.customer_payments add constraint customer_payments_created_by_fkey FOREIGN KEY (created_by) REFERENCES profiles(id);
alter table public.customer_payments add constraint customer_payments_customer_id_fkey FOREIGN KEY (customer_id) REFERENCES customers(id) ON DELETE CASCADE;
alter table public.customers add constraint customers_business_id_fkey FOREIGN KEY (business_id) REFERENCES businesses(id) ON DELETE CASCADE;
alter table public.expenses add constraint expenses_business_id_fkey FOREIGN KEY (business_id) REFERENCES businesses(id) ON DELETE CASCADE;
alter table public.inventory_transactions add constraint inventory_transactions_business_id_fkey FOREIGN KEY (business_id) REFERENCES businesses(id) ON DELETE CASCADE;
alter table public.inventory_transactions add constraint inventory_transactions_created_by_fkey FOREIGN KEY (created_by) REFERENCES profiles(id);
alter table public.inventory_transactions add constraint inventory_transactions_product_id_fkey FOREIGN KEY (product_id) REFERENCES products(id) ON DELETE CASCADE;
alter table public.order_items add constraint order_items_order_id_fkey FOREIGN KEY (order_id) REFERENCES orders(id) ON DELETE CASCADE;
alter table public.order_items add constraint order_items_product_id_fkey FOREIGN KEY (product_id) REFERENCES products(id);
alter table public.order_payments add constraint order_payments_business_id_fkey FOREIGN KEY (business_id) REFERENCES businesses(id) ON DELETE CASCADE;
alter table public.order_payments add constraint order_payments_customer_id_fkey FOREIGN KEY (customer_id) REFERENCES customers(id) ON DELETE SET NULL;
alter table public.order_payments add constraint order_payments_order_id_fkey FOREIGN KEY (order_id) REFERENCES orders(id) ON DELETE CASCADE;
alter table public.order_payments add constraint order_payments_received_by_fkey FOREIGN KEY (received_by) REFERENCES auth.users(id);
alter table public.orders add constraint orders_business_id_fkey FOREIGN KEY (business_id) REFERENCES businesses(id) ON DELETE CASCADE;
alter table public.orders add constraint orders_cancelled_by_fkey FOREIGN KEY (cancelled_by) REFERENCES profiles(id);
alter table public.orders add constraint orders_created_by_fkey FOREIGN KEY (created_by) REFERENCES profiles(id);
alter table public.orders add constraint orders_customer_id_fkey FOREIGN KEY (customer_id) REFERENCES customers(id) ON DELETE SET NULL;
alter table public.product_categories add constraint product_categories_business_id_fkey FOREIGN KEY (business_id) REFERENCES businesses(id) ON DELETE CASCADE;
alter table public.products add constraint products_business_id_fkey FOREIGN KEY (business_id) REFERENCES businesses(id) ON DELETE CASCADE;
alter table public.products add constraint products_category_id_fkey FOREIGN KEY (category_id) REFERENCES product_categories(id) ON DELETE SET NULL;
alter table public.profiles add constraint profiles_id_fkey FOREIGN KEY (id) REFERENCES auth.users(id) ON DELETE CASCADE;
alter table public.refunds add constraint refunds_business_id_fkey FOREIGN KEY (business_id) REFERENCES businesses(id) ON DELETE CASCADE;
alter table public.refunds add constraint refunds_customer_id_fkey FOREIGN KEY (customer_id) REFERENCES customers(id) ON DELETE SET NULL;
alter table public.refunds add constraint refunds_order_id_fkey FOREIGN KEY (order_id) REFERENCES orders(id) ON DELETE CASCADE;
alter table public.refunds add constraint refunds_refunded_by_fkey FOREIGN KEY (refunded_by) REFERENCES auth.users(id);
alter table public.refunds add constraint refunds_return_id_fkey FOREIGN KEY (return_id) REFERENCES returns(id) ON DELETE CASCADE;
alter table public.return_credit_allocations add constraint return_credit_allocations_business_id_fkey FOREIGN KEY (business_id) REFERENCES businesses(id) ON DELETE CASCADE;
alter table public.return_credit_allocations add constraint return_credit_allocations_order_id_fkey FOREIGN KEY (order_id) REFERENCES orders(id) ON DELETE CASCADE;
alter table public.return_credit_allocations add constraint return_credit_allocations_return_id_fkey FOREIGN KEY (return_id) REFERENCES returns(id) ON DELETE CASCADE;
alter table public.return_items add constraint return_items_order_item_id_fkey FOREIGN KEY (order_item_id) REFERENCES order_items(id);
alter table public.return_items add constraint return_items_product_id_fkey FOREIGN KEY (product_id) REFERENCES products(id);
alter table public.return_items add constraint return_items_return_id_fkey FOREIGN KEY (return_id) REFERENCES returns(id) ON DELETE CASCADE;
alter table public.returns add constraint returns_business_id_fkey FOREIGN KEY (business_id) REFERENCES businesses(id) ON DELETE CASCADE;
alter table public.returns add constraint returns_created_by_fkey FOREIGN KEY (created_by) REFERENCES profiles(id);
alter table public.returns add constraint returns_customer_id_fkey FOREIGN KEY (customer_id) REFERENCES customers(id) ON DELETE SET NULL;
alter table public.subscriptions add constraint subscriptions_business_id_fkey FOREIGN KEY (business_id) REFERENCES businesses(id) ON DELETE CASCADE;

-- ===== Indexes =====

CREATE UNIQUE INDEX inventory_transactions_ref_product_key ON public.inventory_transactions USING btree (reference_type, reference_id, type, product_id) WHERE (type <> 'customer_return'::text);
CREATE INDEX order_payments_business_date_idx ON public.order_payments USING btree (business_id, received_at);
CREATE INDEX order_payments_customer_idx ON public.order_payments USING btree (customer_id);
CREATE INDEX order_payments_order_idx ON public.order_payments USING btree (order_id);
CREATE UNIQUE INDEX products_business_id_sku_active_key ON public.products USING btree (business_id, sku) WHERE (is_active = true);
CREATE INDEX refunds_business_date_idx ON public.refunds USING btree (business_id, refunded_at);
CREATE INDEX return_credit_allocations_order_idx ON public.return_credit_allocations USING btree (order_id);

-- ===== Functions =====

CREATE OR REPLACE FUNCTION public.accept_pending_invitations(p_invitation_id uuid DEFAULT NULL::uuid)
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare
  v_user_email text;
  v_invitation record;
begin
  select email into v_user_email from auth.users where id = auth.uid();

  if p_invitation_id is not null then
    select * into v_invitation
    from business_invitations
    where id = p_invitation_id and lower(email) = lower(v_user_email) and status = 'pending';
  else
    select * into v_invitation
    from business_invitations
    where lower(email) = lower(v_user_email) and status = 'pending'
    order by created_at asc limit 1;
  end if;

  if v_invitation.id is null then return null; end if;

  if not exists (select 1 from business_members where business_id = v_invitation.business_id and user_id = auth.uid()) then
    insert into business_members (business_id, user_id, role, permissions)
    values (v_invitation.business_id, auth.uid(), v_invitation.role, v_invitation.permissions);
  end if;

  update business_invitations set status = 'accepted', accepted_at = now() where id = v_invitation.id;
  return v_invitation.business_id;
end;
$function$
;

CREATE OR REPLACE FUNCTION public.activate_test_subscription(p_business_id uuid, p_days integer DEFAULT 30)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare
  v_business_id uuid := p_business_id;
begin
  if not exists (select 1 from profiles where id = auth.uid() and is_platform_admin = true) then
    raise exception 'Not authorized';
  end if;
  if not exists (select 1 from business_members where business_id = v_business_id and user_id = auth.uid()) then
    raise exception 'You are not a member of this business';
  end if;

  update subscriptions
  set status = 'active', start_date = now(), expiry_date = now() + (p_days || ' days')::interval, updated_at = now()
  where business_id = v_business_id;
end;
$function$
;

CREATE OR REPLACE FUNCTION public.adjust_stock(p_product_id uuid, p_quantity_change numeric, p_reason text, p_total_cost numeric default null::numeric)
 returns void
 language plpgsql
 security definer
 set search_path to 'public'
as $function$
declare
  v_business_id uuid;
  v_current_stock numeric;
  v_new_stock numeric;
  v_current_cost numeric;
  v_new_cost numeric;
  v_type text;
begin
  select business_id, stock_quantity, cost_price into v_business_id, v_current_stock, v_current_cost
  from products where id = p_product_id;
  if v_business_id is null then raise exception 'Product not found'; end if;

  if not has_permission(v_business_id, 'inventory', 'edit') then
    raise exception 'You do not have permission to adjust inventory';
  end if;

  if p_quantity_change is null or p_quantity_change = 0 then
    raise exception 'Enter a quantity to add or remove';
  end if;

  v_new_stock := v_current_stock + p_quantity_change;
  if v_new_stock < 0 then raise exception 'Stock cannot go below zero'; end if;

  if p_quantity_change > 0 and p_total_cost is not null and p_total_cost >= 0 and v_new_stock > 0 then
    v_new_cost := ((v_current_stock * v_current_cost) + p_total_cost) / v_new_stock;
    update products set stock_quantity = v_new_stock, cost_price = v_new_cost, updated_at = now() where id = p_product_id;
  else
    update products set stock_quantity = v_new_stock, updated_at = now() where id = p_product_id;
  end if;

  v_type := case
    when p_quantity_change < 0 and p_reason in ('Damaged', 'Expired', 'Lost / Stolen', 'Lost') then 'loss'
    else 'manual_adjustment'
  end;

  insert into inventory_transactions (business_id, product_id, type, quantity, previous_quantity, new_quantity, reason, created_by, unit_cost)
  values (v_business_id, p_product_id, v_type, p_quantity_change, v_current_stock, v_new_stock, p_reason, auth.uid(), v_current_cost);
end;
$function$
;

CREATE OR REPLACE FUNCTION public.admin_find_business(p_search text)
 RETURNS TABLE(business_id uuid, business_name text, owner_name text, owner_email text, plan text, status text, max_users integer, expiry_date timestamp with time zone, member_count bigint)
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
begin
  if not exists (select 1 from profiles where id = auth.uid() and is_platform_admin = true) then
    raise exception 'Not authorized';
  end if;

  return query
  select distinct on (b.id)
    b.id,
    b.name,
    p.full_name,
    u.email::text,
    s.plan,
    s.status,
    s.max_users,
    s.expiry_date,
    (select count(*) from business_members bm2 where bm2.business_id = b.id)
  from businesses b
  join business_members owner_bm on owner_bm.business_id = b.id and owner_bm.role = 'Owner'
  join profiles p on p.id = owner_bm.user_id
  join auth.users u on u.id = owner_bm.user_id
  left join subscriptions s on s.business_id = b.id
  where b.name ilike '%' || p_search || '%'
     or u.email ilike '%' || p_search || '%'
     or p.full_name ilike '%' || p_search || '%'
  order by b.id, owner_bm.created_at
  limit 20;
end;
$function$
;

CREATE OR REPLACE FUNCTION public.admin_list_all_businesses()
 RETURNS TABLE(business_id uuid, business_name text, owner_name text, owner_email text, plan text, status text, max_users integer, expiry_date timestamp with time zone, member_count bigint)
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
begin
  if not exists (select 1 from profiles where id = auth.uid() and is_platform_admin = true) then
    raise exception 'Not authorized';
  end if;

  return query
  select distinct on (b.id)
    b.id,
    b.name,
    p.full_name,
    u.email::text,
    s.plan,
    s.status,
    s.max_users,
    s.expiry_date,
    (select count(*) from business_members bm2 where bm2.business_id = b.id)
  from businesses b
  join business_members owner_bm on owner_bm.business_id = b.id and owner_bm.role = 'Owner'
  join profiles p on p.id = owner_bm.user_id
  join auth.users u on u.id = owner_bm.user_id
  left join subscriptions s on s.business_id = b.id
  order by b.id, owner_bm.created_at;
end;
$function$
;

CREATE OR REPLACE FUNCTION public.admin_update_subscription(p_business_id uuid, p_status text, p_expiry_date timestamp with time zone, p_amount numeric DEFAULT NULL::numeric, p_max_users integer DEFAULT NULL::integer)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
begin
  if not exists (select 1 from profiles where id = auth.uid() and is_platform_admin = true) then
    raise exception 'Not authorized';
  end if;

  update subscriptions
  set status = p_status, expiry_date = p_expiry_date,
      amount = coalesce(p_amount, amount), max_users = coalesce(p_max_users, max_users),
      updated_at = now()
  where business_id = p_business_id;
end;
$function$
;

CREATE OR REPLACE FUNCTION public.app_cancel_order(p_order_id uuid, p_reason text DEFAULT 'Order cancelled'::text)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare
  v_business_id uuid;
  v_status text;
  v_credited numeric;
  v_item record;
begin
  select business_id, status, credited_amount into v_business_id, v_status, v_credited
  from orders where id = p_order_id;

  if v_business_id is null then
    raise exception 'Order not found';
  end if;

  if not has_permission(v_business_id, 'orders', 'delete') then
    raise exception 'Not authorized for this business';
  end if;

  if v_status = 'cancelled' then
    raise exception 'This order is already cancelled';
  end if;

  if exists (select 1 from order_items where order_id = p_order_id and returned_quantity > 0) then
    raise exception 'Some items on this order were already returned. Process a return for the remaining items instead of cancelling.';
  end if;

  if v_credited > 0 then
    raise exception 'A return credit has been applied to this order. Process a return for the remaining items instead of cancelling.';
  end if;

  for v_item in select oi.product_id, oi.quantity from order_items oi where oi.order_id = p_order_id loop
    update products set stock_quantity = stock_quantity + v_item.quantity where id = v_item.product_id;

    insert into inventory_transactions (
      business_id, product_id, type, quantity, previous_quantity, new_quantity, reason, reference_type, reference_id, created_by
    )
    select v_business_id, v_item.product_id, 'return', v_item.quantity,
           p.stock_quantity - v_item.quantity, p.stock_quantity,
           p_reason, 'order', p_order_id, auth.uid()
    from products p where p.id = v_item.product_id;
  end loop;

  insert into refunds (business_id, order_id, customer_id, amount, payment_method, reason, refunded_by)
  select business_id, order_id, customer_id, sum(amount), payment_method, 'order_cancelled', auth.uid()
  from order_payments where order_id = p_order_id
  group by business_id, order_id, customer_id, payment_method
  having sum(amount) > 0;

  update orders set status = 'cancelled', updated_at = now() where id = p_order_id;
end;
$function$
;

CREATE OR REPLACE FUNCTION public.app_record_order_payment(p_order_id uuid, p_amount numeric, p_payment_method text DEFAULT NULL::text)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare
  v_order record;
  v_due numeric;
begin
  select * into v_order from orders where id = p_order_id;
  if v_order.id is null then
    raise exception 'Order not found';
  end if;

  if not has_permission(v_order.business_id, 'orders', 'edit') then
    raise exception 'You do not have permission to record payments on orders';
  end if;

  if v_order.status = 'cancelled' then
    raise exception 'Cannot record payment on a cancelled order';
  end if;

  if p_amount is null or p_amount <= 0 then
    raise exception 'Amount must be greater than 0';
  end if;

  v_due := greatest(0, v_order.total - v_order.amount_paid - v_order.credited_amount);
  if round(p_amount, 2) > round(v_due, 2) then
    raise exception 'Amount exceeds the outstanding balance of %', v_due;
  end if;

  update orders set amount_paid = amount_paid + p_amount, updated_at = now() where id = p_order_id;

  insert into order_payments (business_id, order_id, customer_id, amount, payment_method, received_by)
  values (v_order.business_id, p_order_id, v_order.customer_id, p_amount, coalesce(p_payment_method, v_order.payment_method, 'cash'), auth.uid());
end;
$function$
;

CREATE OR REPLACE FUNCTION public.business_subscription_active(p_business_id uuid)
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
  select exists (
    select 1 from subscriptions s
    where s.business_id = p_business_id
      and s.status in ('active', 'trial')
      and (s.expiry_date is null or s.expiry_date > now())
  );
$function$
;

CREATE OR REPLACE FUNCTION public.create_business_for_new_user(p_name text, p_category text, p_phone text, p_address text, p_currency text)
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare
  v_business_id uuid;
  v_full_permissions jsonb := '{
    "dashboard": {"view": true},
    "orders": {"view": true, "add": true, "edit": true, "delete": true},
    "customers": {"view": true, "add": true, "edit": true, "delete": true},
    "products": {"view": true, "add": true, "edit": true, "delete": true},
    "inventory": {"view": true, "edit": true},
    "expenses": {"view": true, "add": true, "edit": true, "delete": true},
    "reports": {"view": true},
    "returns": {"view": true, "add": true},
    "team": {"view": true, "add": true, "edit": true, "delete": true},
    "settings": {"view": true, "edit": true},
    "data": {"view": true}
  }'::jsonb;
begin
  -- Deliberately no "already has a business, return it" short-circuit here:
  -- this is called from the explicit "+ Create New Business" action, and one
  -- account is allowed to own multiple businesses. Each one gets its own
  -- Owner membership, subscription, and (via business_id scoping everywhere
  -- else in the schema) its own separate data/exports.
  insert into businesses (name, category, phone, address, currency)
  values (p_name, p_category, p_phone, p_address, coalesce(p_currency, 'PKR'))
  returning id into v_business_id;

  insert into business_members (business_id, user_id, role, permissions)
  values (v_business_id, auth.uid(), 'Owner', v_full_permissions);

  insert into subscriptions (business_id, plan, status, amount, currency, start_date, expiry_date, max_users)
  values (v_business_id, 'monthly', 'trial', 0, coalesce(p_currency, 'PKR'), now(), now() + interval '15 days', 2);

  return v_business_id;
end;
$function$
;

create or replace function public.create_order(p_business_id uuid, p_customer_id uuid, p_discount_type text, p_discount_value numeric, p_notes text, p_items jsonb, p_amount_paid numeric default null::numeric, p_payment_method text default 'cash'::text, p_client_ref text default null)
 returns uuid
 language plpgsql
 security definer
 set search_path to 'public'
as $function$
declare
  v_business_id uuid := p_business_id;
  v_order_id uuid;
  v_order_number text;
  v_next_seq integer;
  v_subtotal numeric := 0;
  v_discount numeric := 0;
  v_discount_value numeric := coalesce(p_discount_value, 0);
  v_discount_type text := coalesce(p_discount_type, 'flat');
  v_total numeric;
  v_amount_paid numeric;
  v_order_paid numeric;
  v_extra numeric := 0;
  v_previous_due numeric := 0;
  v_apply numeric;
  v_old record;
  v_item jsonb;
  v_product record;
  v_qty numeric;
  v_unit_price numeric;
  v_standard_price numeric;
  v_packs numeric;
  v_line_subtotal numeric;
  v_existing jsonb;
  v_is_owner boolean;
  v_sales jsonb;
  v_limit numeric;
begin
  if not exists (select 1 from business_members where business_id = v_business_id and user_id = auth.uid()) then
    raise exception 'You are not a member of this business';
  end if;

  if not has_permission(v_business_id, 'orders', 'add') then
    raise exception 'You do not have permission to create orders';
  end if;

  if p_client_ref is not null then
    select result into v_existing from client_operations where business_id = v_business_id and client_ref = p_client_ref;
    if v_existing is not null then
      return (v_existing->>'order_id')::uuid;
    end if;
  end if;

  v_is_owner := is_business_owner(v_business_id);
  select coalesce(permissions->'sales', '{}'::jsonb) into v_sales
  from business_members where business_id = v_business_id and user_id = auth.uid();

  if p_customer_id is not null and not exists (select 1 from customers where id = p_customer_id and business_id = v_business_id) then
    raise exception 'Invalid customer';
  end if;

  if p_items is null or jsonb_typeof(p_items) <> 'array' or jsonb_array_length(p_items) = 0 then
    raise exception 'SALE_EMPTY: Add at least one product to the order.';
  end if;

  -- Validate every line and work out the subtotal before anything is written.
  for v_item in select * from jsonb_array_elements(p_items) loop
    select name, selling_price, unit_type, pack_size, pack_price into v_product
    from products where id = (v_item->>'product_id')::uuid and business_id = v_business_id;
    if not found then
      raise exception 'Invalid product in order';
    end if;

    v_qty := (v_item->>'quantity')::numeric;
    if v_qty is null or v_qty <= 0 then
      raise exception 'SALE_BAD_QUANTITY: The quantity of % must be more than 0.', v_product.name;
    end if;
    if v_product.unit_type in ('each', 'pack') and v_qty <> trunc(v_qty) then
      raise exception 'SALE_BAD_QUANTITY: % is sold in whole pieces, so its quantity can''t be %.', v_product.name, v_qty;
    end if;

    -- The price the item sells at without anyone changing it: the selling
    -- price, or for pack items the blend of whole packs and loose pieces.
    if v_product.unit_type = 'pack' and coalesce(v_product.pack_size, 0) > 0 and v_product.pack_price is not null then
      v_packs := floor(v_qty / v_product.pack_size + 1e-9);
      v_standard_price := (v_packs * v_product.pack_price + (v_qty - v_packs * v_product.pack_size) * v_product.selling_price) / v_qty;
    else
      v_standard_price := v_product.selling_price;
    end if;

    v_unit_price := coalesce((v_item->>'unit_price_override')::numeric, v_product.selling_price);
    if abs(round(v_unit_price * v_qty, 2) - round(v_standard_price * v_qty, 2)) > 0.01 then
      if not v_is_owner and (v_sales->>'price')::boolean is not true then
        raise exception 'SALE_PRICE_NOT_ALLOWED: You are not allowed to change the price of %.', v_product.name;
      end if;
      if v_unit_price <= 0 then
        raise exception 'SALE_BAD_PRICE: The price of % must be more than 0.', v_product.name;
      end if;
    end if;

    v_subtotal := v_subtotal + round(v_unit_price * v_qty, 2);
  end loop;

  -- Discount
  if v_discount_type not in ('flat', 'percentage') then
    raise exception 'Invalid discount type';
  end if;
  if v_discount_value < 0 then
    raise exception 'SALE_BAD_DISCOUNT: A discount can''t be less than 0.';
  end if;
  if v_discount_value > 0 then
    if v_discount_type = 'percentage' then
      if v_discount_value > 100 then
        raise exception 'SALE_BAD_DISCOUNT: A discount can''t be more than 100%%.';
      end if;
      if not v_is_owner then
        if (v_sales->>'discount_percent')::boolean is not true then
          raise exception 'SALE_DISCOUNT_NOT_ALLOWED: You are not allowed to give a percentage discount.';
        end if;
        v_limit := nullif(v_sales->>'discount_percent_max', '')::numeric;
        if v_limit is not null and v_discount_value > v_limit then
          raise exception 'SALE_DISCOUNT_OVER_LIMIT: You can give at most % percent discount.', v_limit;
        end if;
      end if;
      v_discount := round(v_subtotal * (v_discount_value / 100), 2);
    else
      if v_discount_value > v_subtotal then
        raise exception 'SALE_BAD_DISCOUNT: The discount can''t be more than the order subtotal.';
      end if;
      if not v_is_owner then
        if (v_sales->>'discount_flat')::boolean is not true then
          raise exception 'SALE_DISCOUNT_NOT_ALLOWED: You are not allowed to give a discount in rupees.';
        end if;
        v_limit := nullif(v_sales->>'discount_flat_max', '')::numeric;
        if v_limit is not null and v_discount_value > v_limit then
          raise exception 'SALE_DISCOUNT_OVER_LIMIT: You can give at most Rs. % discount.', v_limit;
        end if;
      end if;
      v_discount := round(v_discount_value, 2);
    end if;
  end if;

  v_total := greatest(v_subtotal - v_discount, 0);
  v_amount_paid := round(coalesce(p_amount_paid, v_total), 2);

  if v_amount_paid < 0 then
    raise exception 'SALE_BAD_PAYMENT: The amount paid can''t be less than 0.';
  end if;

  if p_customer_id is null then
    if v_amount_paid < v_total then
      raise exception 'Walk-in orders must be paid in full';
    end if;
    if v_amount_paid > v_total then
      raise exception 'SALE_OVERPAID: The amount paid is more than the order total. Enter the change separately.';
    end if;
  elsif v_amount_paid > v_total then
    select coalesce(sum(total - amount_paid - credited_amount), 0) into v_previous_due
    from orders where customer_id = p_customer_id and status = 'completed'
      and total - amount_paid - credited_amount > 0;
    if v_amount_paid > v_total + round(v_previous_due, 2) then
      raise exception 'SALE_OVERPAID_CUSTOMER: The amount paid is more than this order plus the customer''s earlier balance (Rs. %).', round(v_total + v_previous_due, 2);
    end if;
  end if;

  v_order_paid := least(v_amount_paid, v_total);
  v_extra := v_amount_paid - v_order_paid;

  update businesses set next_order_number = next_order_number + 1
  where id = v_business_id
  returning next_order_number - 1 into v_next_seq;
  v_order_number := 'ORD-' || lpad(v_next_seq::text, 4, '0');

  insert into orders (business_id, customer_id, order_number, status, subtotal, discount_type, discount_value, discount, total, notes, amount_paid, payment_method)
  values (v_business_id, p_customer_id, v_order_number, 'completed', v_subtotal, v_discount_type, v_discount_value, v_discount, v_total, p_notes, v_order_paid, coalesce(p_payment_method, 'cash'))
  returning id into v_order_id;

  if v_order_paid > 0 then
    insert into order_payments (business_id, order_id, customer_id, amount, payment_method, received_by)
    values (v_business_id, v_order_id, p_customer_id, v_order_paid, coalesce(p_payment_method, 'cash'), auth.uid());
  end if;

  -- Money paid above this order clears the customer's oldest udhaar first.
  if v_extra > 0 then
    for v_old in
      select id, total - amount_paid - credited_amount as due
      from orders
      where customer_id = p_customer_id and status = 'completed' and id <> v_order_id
        and total - amount_paid - credited_amount > 0
      order by created_at asc
    loop
      exit when v_extra <= 0;
      v_apply := least(v_extra, v_old.due);
      update orders set amount_paid = amount_paid + v_apply, updated_at = now() where id = v_old.id;
      insert into order_payments (business_id, order_id, customer_id, amount, payment_method, received_by)
      values (v_business_id, v_old.id, p_customer_id, v_apply, coalesce(p_payment_method, 'cash'), auth.uid());
      v_extra := v_extra - v_apply;
    end loop;
  end if;

  for v_item in select * from jsonb_array_elements(p_items) loop
    select selling_price, cost_price, stock_quantity into v_product from products where id = (v_item->>'product_id')::uuid;
    v_unit_price := coalesce((v_item->>'unit_price_override')::numeric, v_product.selling_price);
    v_line_subtotal := round(v_unit_price * (v_item->>'quantity')::numeric, 2);

    insert into order_items (order_id, product_id, quantity, unit_price, unit_cost, subtotal)
    values (v_order_id, (v_item->>'product_id')::uuid, (v_item->>'quantity')::numeric, v_unit_price, v_product.cost_price, v_line_subtotal);

    update products set stock_quantity = stock_quantity - (v_item->>'quantity')::numeric where id = (v_item->>'product_id')::uuid;

    insert into inventory_transactions (business_id, product_id, type, quantity, previous_quantity, new_quantity, reason, reference_type, reference_id, created_by)
    values (v_business_id, (v_item->>'product_id')::uuid, 'sale', -(v_item->>'quantity')::numeric,
            v_product.stock_quantity, v_product.stock_quantity - (v_item->>'quantity')::numeric, 'Order sale', 'order', v_order_id, auth.uid());
  end loop;

  if p_client_ref is not null then
    insert into client_operations (business_id, client_ref, kind, result)
    values (v_business_id, p_client_ref, 'order', jsonb_build_object('order_id', v_order_id));
  end if;

  return v_order_id;
end;
$function$;

CREATE OR REPLACE FUNCTION public.create_return(p_business_id uuid, p_customer_id uuid, p_items jsonb, p_deduction_type text, p_deduction_value numeric, p_notes text, p_dry_run boolean default false, p_refund_method text default 'cash'::text, p_client_ref text default null)
 returns jsonb
 language plpgsql
 security definer
 set search_path to 'public'
as $function$
declare
  v_business_id uuid := p_business_id;
  v_return_id uuid;
  v_return_number text;
  v_next_seq integer;
  v_gross numeric := 0;
  v_deduction numeric := 0;
  v_net numeric;
  v_item jsonb;
  v_product_id uuid;
  v_product_name text;
  v_quantity numeric;
  v_matched_order_item_id uuid;
  v_unit_price numeric;
  v_unit_cost numeric;
  v_current_stock numeric;
  v_line_items jsonb := '[]'::jsonb;
  v_line_subtotal numeric;
  v_unit_type text;
  v_pack_size numeric;
  v_pack_price numeric;
  v_packs numeric;
  v_loose numeric;
  v_refund_method text := coalesce(nullif(p_refund_method, ''), 'cash');
  v_customer_due numeric := 0;
  v_credit numeric := 0;
  v_cash_refund numeric := 0;
  v_remaining numeric;
  v_apply numeric;
  v_ord record;
  v_existing jsonb;
  v_result jsonb;
  v_is_owner boolean;
  v_sales jsonb;
  v_no_receipt numeric := 0;
  v_no_receipt_pct numeric := 100;
  v_no_receipt_max numeric;
begin
  if not has_permission(v_business_id, 'returns', 'add') then
    raise exception 'You do not have permission to process returns';
  end if;

  if p_client_ref is not null and not p_dry_run then
    select result into v_existing from client_operations where business_id = v_business_id and client_ref = p_client_ref;
    if v_existing is not null then
      return v_existing;
    end if;
  end if;

  v_is_owner := is_business_owner(v_business_id);
  select coalesce(permissions->'sales', '{}'::jsonb) into v_sales
  from business_members where business_id = v_business_id and user_id = auth.uid();
  if not v_is_owner then
    v_no_receipt_pct := least(greatest(coalesce(nullif(v_sales->>'return_no_receipt_percent', '')::numeric, 100), 0), 100);
    v_no_receipt_max := nullif(v_sales->>'return_no_receipt_max', '')::numeric;
  end if;

  if p_items is null or jsonb_typeof(p_items) <> 'array' or jsonb_array_length(p_items) = 0 then
    raise exception 'RETURN_EMPTY: Add at least one product being returned.';
  end if;

  if v_refund_method not in ('cash', 'card', 'bank', 'online', 'other') then
    raise exception 'Invalid refund method';
  end if;

  if p_customer_id is not null and not exists (select 1 from customers where id = p_customer_id and business_id = v_business_id) then
    raise exception 'Invalid customer';
  end if;

  if not p_dry_run then
    update businesses set next_return_number = next_return_number + 1
    where id = v_business_id
    returning next_return_number - 1 into v_next_seq;
    v_return_number := 'RET-' || lpad(v_next_seq::text, 4, '0');
    insert into returns (business_id, customer_id, return_number, notes, created_by)
    values (v_business_id, p_customer_id, v_return_number, p_notes, auth.uid()) returning id into v_return_id;
  end if;

  for v_item in select * from jsonb_array_elements(p_items) loop
    v_product_id := (v_item->>'product_id')::uuid;
    v_quantity := (v_item->>'quantity')::numeric;

    select name into v_product_name from products where id = v_product_id and business_id = v_business_id;
    if v_product_name is null then raise exception 'Invalid product in return'; end if;
    if v_quantity is null or v_quantity <= 0 then
      raise exception 'RETURN_BAD_QUANTITY: The quantity of % must be more than 0.', v_product_name;
    end if;

    v_matched_order_item_id := null;

    select oi.id, oi.unit_price, oi.unit_cost into v_matched_order_item_id, v_unit_price, v_unit_cost
    from order_items oi
    join orders o on o.id = oi.order_id
    left join (
      select reference_id, sum(quantity) as returned_qty from inventory_transactions
      where type = 'customer_return' and reference_type = 'order_item' group by reference_id
    ) ret on ret.reference_id = oi.id
    where oi.product_id = v_product_id and o.business_id = v_business_id and o.status != 'cancelled'
      and (oi.quantity - coalesce(ret.returned_qty, 0)) >= v_quantity
    order by case when p_customer_id is not null and o.customer_id = p_customer_id then 0 else 1 end, o.created_at desc
    limit 1;

    if v_matched_order_item_id is null then
      select unit_type, pack_size, pack_price, selling_price, cost_price
      into v_unit_type, v_pack_size, v_pack_price, v_unit_price, v_unit_cost
      from products where id = v_product_id;

      if v_unit_type = 'pack' and v_pack_size is not null and v_pack_size > 0 then
        v_packs := floor(v_quantity / v_pack_size + 1e-9);
        v_loose := v_quantity - v_packs * v_pack_size;
        v_line_subtotal := round(v_packs * coalesce(v_pack_price, 0) + v_loose * v_unit_price, 2);
        v_unit_price := case when v_quantity > 0 then round(v_line_subtotal / v_quantity, 6) else v_unit_price end;
      else
        v_line_subtotal := round(v_unit_price * v_quantity, 2);
      end if;

      if not v_is_owner and (v_sales->>'return_no_receipt')::boolean is not true then
        raise exception 'RETURN_NO_RECEIPT_NOT_ALLOWED: % was not found in any earlier sale, and you are not allowed to take returns without a receipt.', v_product_name;
      end if;
      if v_no_receipt_pct < 100 then
        v_line_subtotal := round(v_line_subtotal * v_no_receipt_pct / 100, 2);
        v_unit_price := case when v_quantity > 0 then round(v_line_subtotal / v_quantity, 6) else v_unit_price end;
      end if;
      v_no_receipt := v_no_receipt + v_line_subtotal;
    else
      v_line_subtotal := round(v_unit_price * v_quantity, 2);
    end if;

    v_gross := v_gross + v_line_subtotal;

    v_line_items := v_line_items || jsonb_build_object(
      'product_id', v_product_id, 'product_name', v_product_name, 'quantity', v_quantity,
      'unit_price', v_unit_price, 'subtotal', v_line_subtotal, 'matched_sale', v_matched_order_item_id is not null
    );

    if not p_dry_run then
      insert into return_items (return_id, product_id, order_item_id, quantity, unit_price, unit_cost, subtotal)
      values (v_return_id, v_product_id, v_matched_order_item_id, v_quantity, v_unit_price, v_unit_cost, v_line_subtotal);

      if v_matched_order_item_id is not null then
        update order_items set returned_quantity = returned_quantity + v_quantity where id = v_matched_order_item_id;
      end if;

      select stock_quantity into v_current_stock from products where id = v_product_id;
      update products set stock_quantity = stock_quantity + v_quantity where id = v_product_id;

      insert into inventory_transactions (business_id, product_id, type, quantity, previous_quantity, new_quantity, reason, reference_type, reference_id, created_by)
      values (v_business_id, v_product_id, 'customer_return', v_quantity, v_current_stock, v_current_stock + v_quantity, 'Customer return', 'order_item', v_matched_order_item_id, auth.uid());
    end if;
  end loop;

  if v_no_receipt_max is not null and v_no_receipt > v_no_receipt_max then
    raise exception 'RETURN_NO_RECEIPT_OVER_LIMIT: You can refund at most Rs. % for items without a receipt.', v_no_receipt_max;
  end if;

  if p_deduction_type = 'percentage' then
    v_deduction := round(v_gross * (p_deduction_value / 100), 2);
  else
    v_deduction := round(p_deduction_value, 2);
  end if;
  v_net := round(greatest(v_gross - v_deduction, 0), 2);

  -- A customer who still owes money gets the return value knocked off their
  -- balance first; handing them cash while they owe us would leave the
  -- khata overstated. Only what exceeds their balance is paid out.
  if p_customer_id is not null and v_net > 0 then
    select coalesce(sum(total - amount_paid - credited_amount), 0) into v_customer_due
    from orders
    where business_id = v_business_id and customer_id = p_customer_id and status = 'completed'
      and total - amount_paid - credited_amount > 0;
    v_credit := least(v_net, v_customer_due);
  end if;
  v_cash_refund := v_net - v_credit;

  if not p_dry_run then
    if v_credit > 0 then
      v_remaining := v_credit;
      for v_ord in
        select id, total - amount_paid - credited_amount as due
        from orders
        where business_id = v_business_id and customer_id = p_customer_id and status = 'completed'
          and total - amount_paid - credited_amount > 0
        order by created_at asc
      loop
        exit when v_remaining <= 0;
        v_apply := least(v_remaining, v_ord.due);
        update orders set credited_amount = credited_amount + v_apply, updated_at = now() where id = v_ord.id;
        insert into return_credit_allocations (business_id, return_id, order_id, amount)
        values (v_business_id, v_return_id, v_ord.id, v_apply);
        v_remaining := v_remaining - v_apply;
      end loop;
    end if;

    if v_cash_refund > 0 then
      insert into refunds (business_id, return_id, customer_id, amount, payment_method, reason, refunded_by)
      values (v_business_id, v_return_id, p_customer_id, v_cash_refund, v_refund_method, 'return', auth.uid());
    end if;

    update returns set gross_amount = v_gross, deduction_type = p_deduction_type, deduction_value = p_deduction_value,
      deduction_amount = v_deduction, net_amount = v_net,
      credit_applied = v_credit, cash_refunded = v_cash_refund, refund_method = v_refund_method,
      no_receipt_amount = v_no_receipt
    where id = v_return_id;
  end if;

  v_result := jsonb_build_object('return_id', v_return_id, 'return_number', v_return_number, 'items', v_line_items,
    'gross_amount', v_gross, 'deduction_amount', v_deduction, 'net_amount', v_net,
    'customer_due', v_customer_due, 'credit_applied', v_credit, 'cash_refund', v_cash_refund,
    'no_receipt_amount', v_no_receipt, 'no_receipt_percent', v_no_receipt_pct);

  if p_client_ref is not null and not p_dry_run then
    insert into client_operations (business_id, client_ref, kind, result)
    values (v_business_id, p_client_ref, 'return', v_result);
  end if;

  return v_result;
end;
$function$
;

CREATE OR REPLACE FUNCTION public.get_customers_with_balance(p_business_id uuid)
 RETURNS TABLE(id uuid, name text, phone text, total_purchases numeric, total_paid numeric, total_due numeric)
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare v_business_id uuid := p_business_id;
begin
  if not has_permission(v_business_id, 'customers', 'view') then
    raise exception 'You do not have permission to view customers';
  end if;

  return query
  select c.id, c.name, c.phone,
    coalesce(o.total_purchases, 0) as total_purchases,
    coalesce(o.total_paid_orders, 0) + coalesce(p.total_extra_payments, 0) as total_paid,
    greatest(coalesce(o.total_purchases, 0)
      - coalesce(o.total_credited, 0)
      - (coalesce(o.total_paid_orders, 0) + coalesce(p.total_extra_payments, 0)), 0) as total_due
  from customers c
  left join (
    select customer_id, sum(total) as total_purchases, sum(amount_paid) as total_paid_orders, sum(credited_amount) as total_credited
    from orders where business_id = v_business_id and status = 'completed' group by customer_id
  ) o on o.customer_id = c.id
  left join (
    select customer_id, sum(amount) as total_extra_payments from customer_payments where business_id = v_business_id group by customer_id
  ) p on p.customer_id = c.id
  where c.business_id = v_business_id
  order by c.name;
end;
$function$
;

CREATE OR REPLACE FUNCTION public.get_dashboard_stats(p_business_id uuid)
 returns table(today_sales numeric, today_returns numeric, today_orders integer, today_expenses numeric, today_profit numeric, total_outstanding numeric, payment_breakdown jsonb)
 language plpgsql
 security definer
 set search_path to 'public'
as $function$
declare
  v_business_id uuid := p_business_id;
  v_today date := (now() at time zone 'Asia/Karachi')::date;
  v_sales numeric := 0; v_cogs numeric := 0; v_expenses numeric := 0; v_order_count integer := 0;
  v_returns_revenue numeric := 0; v_returns_cogs numeric := 0; v_outstanding numeric := 0;
  v_stock_loss numeric := 0;
  v_breakdown jsonb;
begin
  if not has_permission(v_business_id, 'dashboard', 'view') then
    raise exception 'You do not have permission to view the dashboard';
  end if;

  select coalesce(sum(o.total), 0), count(*) into v_sales, v_order_count from orders o
  where o.business_id = v_business_id and (o.created_at at time zone 'Asia/Karachi')::date = v_today and o.status = 'completed';
  select coalesce(sum(oi.unit_cost * oi.quantity), 0) into v_cogs from order_items oi join orders o on o.id = oi.order_id
  where o.business_id = v_business_id and (o.created_at at time zone 'Asia/Karachi')::date = v_today and o.status = 'completed';
  select coalesce(sum(net_amount), 0) into v_returns_revenue from returns
  where business_id = v_business_id and (created_at at time zone 'Asia/Karachi')::date = v_today;
  select coalesce(sum(ri.unit_cost * ri.quantity), 0) into v_returns_cogs from return_items ri join returns r on r.id = ri.return_id
  where r.business_id = v_business_id and (r.created_at at time zone 'Asia/Karachi')::date = v_today;
  select coalesce(sum(amount), 0) into v_expenses from expenses where business_id = v_business_id and date = v_today;
  select coalesce(sum(-it.quantity * coalesce(it.unit_cost, 0)), 0) into v_stock_loss from inventory_transactions it
  where it.business_id = v_business_id and it.type = 'loss' and (it.created_at at time zone 'Asia/Karachi')::date = v_today;
  select coalesce(sum(greatest(total - amount_paid - credited_amount, 0)), 0) into v_outstanding
  from orders where business_id = v_business_id and status = 'completed';

  select coalesce(jsonb_object_agg(payment_method, total), '{}'::jsonb) into v_breakdown from (
    select payment_method, sum(amt) as total from (
      select payment_method, amount as amt from order_payments
      where business_id = v_business_id and (received_at at time zone 'Asia/Karachi')::date = v_today
      union all
      select payment_method, -amount from refunds
      where business_id = v_business_id and (refunded_at at time zone 'Asia/Karachi')::date = v_today
    ) m group by payment_method
  ) t;

  return query select
    v_sales,
    v_returns_revenue,
    v_order_count,
    v_expenses,
    (v_sales - v_returns_revenue) - (v_cogs - v_returns_cogs) - v_expenses - v_stock_loss,
    v_outstanding,
    v_breakdown;
end;
$function$
;

CREATE OR REPLACE FUNCTION public.get_report(p_business_id uuid, p_start_date date, p_end_date date)
 returns jsonb
 language plpgsql
 security definer
 set search_path to 'public'
as $function$
declare
  v_business_id uuid := p_business_id; v_result jsonb; v_total_sales numeric := 0; v_order_count integer := 0; v_avg_order numeric := 0;
  v_revenue numeric := 0; v_cogs numeric := 0; v_gross_profit numeric := 0; v_expenses numeric := 0; v_net_profit numeric := 0;
  v_returns_revenue numeric := 0; v_returns_cogs numeric := 0; v_top_products jsonb; v_expense_categories jsonb; v_payment_breakdown jsonb;
  v_stock_loss numeric := 0; v_stock_loss_items jsonb; v_no_receipt numeric := 0; v_no_receipt_count integer := 0;
begin
  if not has_permission(v_business_id, 'reports', 'view') then
    raise exception 'You do not have permission to view reports';
  end if;

  select coalesce(sum(total), 0), count(*) into v_total_sales, v_order_count from orders
  where business_id = v_business_id and (created_at at time zone 'Asia/Karachi')::date between p_start_date and p_end_date and status = 'completed';
  select coalesce(sum(oi.unit_cost * oi.quantity), 0) into v_cogs from order_items oi join orders o on o.id = oi.order_id
  where o.business_id = v_business_id and (o.created_at at time zone 'Asia/Karachi')::date between p_start_date and p_end_date and o.status = 'completed';
  select coalesce(sum(net_amount), 0) into v_returns_revenue from returns
  where business_id = v_business_id and (created_at at time zone 'Asia/Karachi')::date between p_start_date and p_end_date;
  select coalesce(sum(ri.unit_cost * ri.quantity), 0) into v_returns_cogs from return_items ri join returns r on r.id = ri.return_id
  where r.business_id = v_business_id and (r.created_at at time zone 'Asia/Karachi')::date between p_start_date and p_end_date;
  select coalesce(sum(no_receipt_amount), 0), count(*) filter (where no_receipt_amount > 0) into v_no_receipt, v_no_receipt_count from returns
  where business_id = v_business_id and (created_at at time zone 'Asia/Karachi')::date between p_start_date and p_end_date;
  v_revenue := v_total_sales - v_returns_revenue;
  v_cogs := v_cogs - v_returns_cogs;
  v_avg_order := case when v_order_count > 0 then v_total_sales / v_order_count else 0 end;
  v_gross_profit := v_revenue - v_cogs;
  select coalesce(sum(amount), 0) into v_expenses from expenses where business_id = v_business_id and date between p_start_date and p_end_date;

  select coalesce(sum(-it.quantity * coalesce(it.unit_cost, 0)), 0) into v_stock_loss
  from inventory_transactions it
  where it.business_id = v_business_id and it.type = 'loss'
    and (it.created_at at time zone 'Asia/Karachi')::date between p_start_date and p_end_date;

  select coalesce(jsonb_agg(row_to_json(t)), '[]'::jsonb) into v_stock_loss_items from (
    select p.name, it.reason, sum(-it.quantity) as quantity, sum(-it.quantity * coalesce(it.unit_cost, 0)) as amount
    from inventory_transactions it join products p on p.id = it.product_id
    where it.business_id = v_business_id and it.type = 'loss'
      and (it.created_at at time zone 'Asia/Karachi')::date between p_start_date and p_end_date
    group by p.name, it.reason order by amount desc limit 10
  ) t;

  v_net_profit := v_gross_profit - v_expenses - v_stock_loss;

  select coalesce(jsonb_agg(row_to_json(t)), '[]'::jsonb) into v_top_products from (
    select p.name, sum(oi.quantity) as quantity_sold, sum(oi.subtotal) as revenue
    from order_items oi join orders o on o.id = oi.order_id join products p on p.id = oi.product_id
    where o.business_id = v_business_id and (o.created_at at time zone 'Asia/Karachi')::date between p_start_date and p_end_date and o.status = 'completed'
    group by p.name order by quantity_sold desc limit 5
  ) t;
  select coalesce(jsonb_agg(row_to_json(t)), '[]'::jsonb) into v_expense_categories from (
    select category, sum(amount) as total from expenses where business_id = v_business_id and date between p_start_date and p_end_date
    group by category order by total desc
  ) t;
  select coalesce(jsonb_object_agg(payment_method, total), '{}'::jsonb) into v_payment_breakdown from (
    select payment_method, sum(amt) as total from (
      select payment_method, amount as amt from order_payments
      where business_id = v_business_id and (received_at at time zone 'Asia/Karachi')::date between p_start_date and p_end_date
      union all
      select payment_method, -amount from refunds
      where business_id = v_business_id and (refunded_at at time zone 'Asia/Karachi')::date between p_start_date and p_end_date
    ) m group by payment_method
  ) t;

  v_result := jsonb_build_object(
    'total_sales', v_revenue, 'gross_sales', v_total_sales, 'returns', v_returns_revenue, 'no_receipt_returns', v_no_receipt, 'no_receipt_return_count', v_no_receipt_count, 'order_count', v_order_count, 'avg_order_value', v_avg_order,
    'revenue', v_revenue, 'cogs', v_cogs, 'gross_profit', v_gross_profit,
    'expenses', v_expenses, 'stock_loss', v_stock_loss, 'stock_loss_items', v_stock_loss_items,
    'net_profit', v_net_profit,
    'top_products', v_top_products, 'expense_categories', v_expense_categories, 'payment_breakdown', v_payment_breakdown
  );
  return v_result;
end;
$function$
;

CREATE OR REPLACE FUNCTION public.get_sales_chart(p_business_id uuid, p_days integer default 7)
 returns table(day date, total numeric)
 language plpgsql
 security definer
 set search_path to 'public'
as $function$
declare
  v_business_id uuid := p_business_id;
  v_today date := (now() at time zone 'Asia/Karachi')::date;
begin
  if not has_permission(v_business_id, 'dashboard', 'view') then
    raise exception 'You do not have permission to view the dashboard';
  end if;
  return query
  select d::date as day, coalesce(sum(o.total), 0) as total
  from generate_series(v_today - (p_days - 1), v_today, interval '1 day') d
  left join orders o on o.business_id = v_business_id and (o.created_at at time zone 'Asia/Karachi')::date = d::date and o.status = 'completed'
  group by d order by d;
end;
$function$
;

CREATE OR REPLACE FUNCTION public.get_team_members(p_business_id uuid)
 RETURNS TABLE(id uuid, role text, permissions jsonb, user_id uuid, full_name text, email text, created_at timestamp with time zone)
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
begin
  if not has_permission(p_business_id, 'team', 'view') then
    raise exception 'You do not have permission to view the team';
  end if;

  return query
  select bm.id, bm.role, bm.permissions, bm.user_id, p.full_name, u.email::text, bm.created_at
  from business_members bm
  join profiles p on p.id = bm.user_id
  join auth.users u on u.id = bm.user_id
  where bm.business_id = p_business_id
  order by bm.created_at;
end;
$function$
;

CREATE OR REPLACE FUNCTION public.handle_new_user()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
begin
  insert into public.profiles (id, full_name)
  values (new.id, new.raw_user_meta_data->>'full_name');
  return new;
end;
$function$
;



CREATE OR REPLACE FUNCTION public.invite_team_member(p_business_id uuid, p_email text, p_role_label text, p_permissions jsonb)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare
  v_business_id uuid := p_business_id;
  v_max_users integer;
  v_current_count integer;
begin
  if not has_permission(v_business_id, 'team', 'add') then
    raise exception 'You do not have permission to manage the team';
  end if;

  select max_users into v_max_users from subscriptions where business_id = v_business_id;
  select count(*) into v_current_count from business_members where business_id = v_business_id;
  v_current_count := v_current_count + (select count(*) from business_invitations where business_id = v_business_id and status = 'pending');

  if v_current_count >= v_max_users then raise exception 'User limit reached for your plan'; end if;
  if exists (select 1 from business_invitations where business_id = v_business_id and lower(email) = lower(p_email) and status = 'pending') then
    raise exception 'An invitation for this email is already pending';
  end if;

  insert into business_invitations (business_id, email, role, permissions, invited_by)
  values (v_business_id, lower(trim(p_email)), coalesce(nullif(p_role_label, ''), 'Team Member'), p_permissions, auth.uid());
end;
$function$
;

CREATE OR REPLACE FUNCTION public.list_my_pending_invitations()
 RETURNS TABLE(invitation_id uuid, business_id uuid, business_name text, role text, invited_at timestamp with time zone)
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare
  v_user_email text;
begin
  select email into v_user_email from auth.users where id = auth.uid();
  return query
  select bi.id, bi.business_id, b.name, bi.role, bi.created_at
  from business_invitations bi
  join businesses b on b.id = bi.business_id
  where lower(bi.email) = lower(v_user_email) and bi.status = 'pending'
  order by bi.created_at asc;
end;
$function$
;

CREATE OR REPLACE FUNCTION public.prevent_self_admin_elevation()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
begin
  -- auth.uid() is null for the SQL console / service role, which is how a
  -- platform admin is meant to be appointed.
  if auth.uid() is null then
    return new;
  end if;
  if (tg_op = 'INSERT' and coalesce(new.is_platform_admin, false))
     or (tg_op = 'UPDATE' and new.is_platform_admin is distinct from old.is_platform_admin) then
    if not exists (select 1 from profiles where id = auth.uid() and is_platform_admin = true) then
      raise exception 'Only an existing platform admin can change platform admin status';
    end if;
  end if;
  return new;
end;
$function$
;

CREATE OR REPLACE FUNCTION public.promote_to_co_owner(p_member_id uuid)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare
  v_business_id uuid;
  v_caller_role text;
begin
  select business_id into v_business_id from business_members where id = p_member_id;
  if v_business_id is null then
    raise exception 'Team member not found';
  end if;

  select role into v_caller_role from business_members
  where business_id = v_business_id and user_id = auth.uid();

  if v_caller_role is distinct from 'Owner' then
    raise exception 'Only an existing owner can promote a co-owner';
  end if;

  update business_members
  set role = 'Owner',
      permissions = '{
        "dashboard": {"view": true},
        "orders": {"view": true, "add": true, "edit": true, "delete": true},
        "customers": {"view": true, "add": true, "edit": true, "delete": true},
        "products": {"view": true, "add": true, "edit": true, "delete": true},
        "inventory": {"view": true, "edit": true},
        "expenses": {"view": true, "add": true, "edit": true, "delete": true},
        "reports": {"view": true},
        "returns": {"view": true, "add": true},
        "team": {"view": true, "add": true, "edit": true, "delete": true},
        "settings": {"view": true, "edit": true},
        "data": {"view": true}
      }'::jsonb
  where id = p_member_id;
end;
$function$
;

CREATE OR REPLACE FUNCTION public.record_customer_payment(p_customer_id uuid, p_amount numeric, p_payment_method text default 'cash'::text, p_client_ref text default null)
 returns void
 language plpgsql
 security definer
 set search_path to 'public'
as $function$
declare
  v_business_id uuid;
  v_remaining numeric := round(p_amount, 2);
  v_total_due numeric;
  v_order record;
  v_apply numeric;
begin
  select business_id into v_business_id from customers where id = p_customer_id;

  if v_business_id is null then
    raise exception 'Customer not found';
  end if;

  if not has_permission(v_business_id, 'orders', 'edit') then
    raise exception 'You do not have permission to record payments';
  end if;

  if p_client_ref is not null and exists (
    select 1 from client_operations where business_id = v_business_id and client_ref = p_client_ref
  ) then
    return;
  end if;

  if p_amount <= 0 then
    raise exception 'Payment amount must be greater than 0';
  end if;

  select coalesce(sum(total - amount_paid - credited_amount), 0) into v_total_due
  from orders where customer_id = p_customer_id and status = 'completed'
    and total - amount_paid - credited_amount > 0;

  if v_remaining > round(v_total_due, 2) then
    raise exception 'Amount exceeds the outstanding balance of %', v_total_due;
  end if;

  for v_order in
    select id, total - amount_paid - credited_amount as due
    from orders
    where customer_id = p_customer_id and status = 'completed'
      and total - amount_paid - credited_amount > 0
    order by created_at asc
  loop
    exit when v_remaining <= 0;
    v_apply := least(v_remaining, v_order.due);
    update orders set amount_paid = amount_paid + v_apply, updated_at = now() where id = v_order.id;
    insert into order_payments (business_id, order_id, customer_id, amount, payment_method, received_by)
    values (v_business_id, v_order.id, p_customer_id, v_apply, coalesce(p_payment_method, 'cash'), auth.uid());
    v_remaining := v_remaining - v_apply;
  end loop;

  if p_client_ref is not null then
    insert into client_operations (business_id, client_ref, kind, result)
    values (v_business_id, p_client_ref, 'customer_payment', jsonb_build_object('amount', round(p_amount, 2)));
  end if;
end;
$function$
;

CREATE OR REPLACE FUNCTION public.remove_team_member(p_member_id uuid)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare
  v_business_id uuid;
  v_role text;
  v_caller_member_id uuid;
  v_owner_count integer;
begin
  select business_id, role into v_business_id, v_role from business_members where id = p_member_id;
  if v_business_id is null then
    raise exception 'Team member not found';
  end if;

  if not has_permission(v_business_id, 'team', 'delete') then
    raise exception 'You do not have permission to manage the team';
  end if;

  select id into v_caller_member_id from business_members
  where business_id = v_business_id and user_id = auth.uid();

  if v_caller_member_id = p_member_id then
    raise exception 'You cannot remove yourself';
  end if;

  if v_role = 'Owner' then
    select count(*) into v_owner_count from business_members
    where business_id = v_business_id and role = 'Owner';
    if v_owner_count <= 1 then
      raise exception 'Cannot remove the only owner of the business';
    end if;
  end if;

  delete from business_members where id = p_member_id;
end;
$function$
;

CREATE OR REPLACE FUNCTION public.set_order_cancelled_by()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
begin
  if new.status = 'cancelled' and old.status is distinct from 'cancelled' and new.cancelled_by is null then
    new.cancelled_by := auth.uid();
  end if;
  return new;
end;
$function$
;

CREATE OR REPLACE FUNCTION public.set_order_created_by()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
begin
  if new.created_by is null then
    new.created_by := auth.uid();
  end if;
  return new;
end;
$function$
;

CREATE OR REPLACE FUNCTION public.update_member_permissions(p_member_id uuid, p_permissions jsonb)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare
  v_business_id uuid;
  v_role text;
begin
  select business_id, role into v_business_id, v_role from business_members where id = p_member_id;
  if v_business_id is null then
    raise exception 'Team member not found';
  end if;

  if not has_permission(v_business_id, 'team', 'edit') then
    raise exception 'You do not have permission to manage the team';
  end if;

  if v_role = 'Owner' then
    raise exception 'Owner permissions cannot be edited';
  end if;

  update business_members set permissions = p_permissions where id = p_member_id;
end;
$function$
;

create or replace function public.is_business_owner(p_business_id uuid)
 returns boolean
 language sql
 stable security definer
 set search_path to 'public'
as $function$
  select exists (
    select 1 from business_members
    where business_id = p_business_id and user_id = auth.uid() and role = 'Owner'
  );
$function$;

create or replace function public.can_view_costs(p_business_id uuid)
 returns boolean
 language sql
 stable security definer
 set search_path to 'public'
as $function$
  select public.is_business_owner(p_business_id)
    or exists (
      select 1 from business_members
      where business_id = p_business_id and user_id = auth.uid()
        and ((permissions->'products'->>'edit')::boolean is true
          or (permissions->'inventory'->>'edit')::boolean is true
          or (permissions->'reports'->>'view')::boolean is true)
    );
$function$;

create or replace function public.get_product_costs(p_business_id uuid, p_product_ids uuid[] default null)
 returns table(id uuid, cost_price numeric)
 language plpgsql
 stable security definer
 set search_path to 'public'
as $function$
begin
  if not public.can_view_costs(p_business_id) then
    raise exception 'You do not have permission to view cost prices';
  end if;
  return query
    select p.id, p.cost_price from products p
    where p.business_id = p_business_id and (p_product_ids is null or p.id = any(p_product_ids));
end;
$function$;

create or replace function public.prevent_delete_customer_with_balance()
 returns trigger
 language plpgsql
 security definer
 set search_path to 'public'
as $function$
declare
  v_due numeric;
begin
  select coalesce(sum(total - amount_paid - credited_amount), 0) into v_due
  from orders
  where customer_id = old.id and status = 'completed' and total - amount_paid - credited_amount > 0;

  if round(v_due, 2) > 0 then
    raise exception 'CUSTOMER_HAS_BALANCE: This customer still owes Rs. %. Collect or settle the balance before deleting them.', round(v_due, 2);
  end if;
  return old;
end;
$function$;

-- ===== Row level security =====

alter table public.active_sessions enable row level security;
alter table public.business_invitations enable row level security;
alter table public.business_members enable row level security;
alter table public.businesses enable row level security;
alter table public.customer_payments enable row level security;
alter table public.customers enable row level security;
alter table public.expenses enable row level security;
alter table public.inventory_transactions enable row level security;
alter table public.order_items enable row level security;
alter table public.order_payments enable row level security;
alter table public.orders enable row level security;
alter table public.product_categories enable row level security;
alter table public.products enable row level security;
alter table public.profiles enable row level security;
alter table public.refunds enable row level security;
alter table public.return_credit_allocations enable row level security;
alter table public.return_items enable row level security;
alter table public.returns enable row level security;
alter table public.subscriptions enable row level security;

-- ===== Policies =====

create policy "own session" on public.active_sessions as PERMISSIVE for ALL to public
  using ((user_id = auth.uid()))
  with check ((user_id = auth.uid()));

create policy invitations_delete_requires_permission on public.business_invitations as PERMISSIVE for DELETE to public
  using (has_permission(business_id, 'team'::text, 'delete'::text));

create policy invitations_insert_requires_permission on public.business_invitations as PERMISSIVE for INSERT to public
  with check (has_permission(business_id, 'team'::text, 'add'::text));

create policy invitations_select_requires_permission on public.business_invitations as PERMISSIVE for SELECT to public
  using (has_permission(business_id, 'team'::text, 'view'::text));

create policy invitations_update_requires_permission on public.business_invitations as PERMISSIVE for UPDATE to public
  using (has_permission(business_id, 'team'::text, 'edit'::text));

create policy "own memberships" on public.business_members as PERMISSIVE for SELECT to public
  using ((user_id = auth.uid()));

create policy "permitted view team members" on public.business_members as PERMISSIVE for SELECT to public
  using (has_permission(business_id, 'team'::text, 'view'::text));

create policy "member businesses" on public.businesses as PERMISSIVE for SELECT to public
  using ((id IN ( SELECT business_members.business_id
   FROM business_members
  WHERE (business_members.user_id = auth.uid()))));

create policy "platform admins see all businesses" on public.businesses as PERMISSIVE for SELECT to public
  using ((EXISTS ( SELECT 1
   FROM profiles
  WHERE ((profiles.id = auth.uid()) AND (profiles.is_platform_admin = true)))));

create policy "settings editors update business" on public.businesses as PERMISSIVE for UPDATE to public
  using (has_permission(id, 'settings'::text, 'edit'::text))
  with check (has_permission(id, 'settings'::text, 'edit'::text));

create policy customer_payments_select_requires_permission on public.customer_payments as PERMISSIVE for SELECT to public
  using (has_permission(business_id, 'orders'::text, 'edit'::text));

create policy customers_delete_owner_only on public.customers as RESTRICTIVE for DELETE to public
  using ((EXISTS ( SELECT 1
   FROM business_members
  WHERE ((business_members.business_id = customers.business_id) AND (business_members.user_id = auth.uid()) AND (business_members.role = 'Owner'::text)))));

create policy customers_delete_requires_permission on public.customers as PERMISSIVE for DELETE to public
  using (has_permission(business_id, 'customers'::text, 'delete'::text));

create policy customers_insert_requires_permission on public.customers as PERMISSIVE for INSERT to public
  with check (has_permission(business_id, 'customers'::text, 'add'::text));

create policy customers_select_requires_permission on public.customers as PERMISSIVE for SELECT to public
  using (has_permission(business_id, 'customers'::text, 'view'::text));

create policy customers_update_requires_permission on public.customers as PERMISSIVE for UPDATE to public
  using (has_permission(business_id, 'customers'::text, 'edit'::text));

create policy expenses_delete_requires_permission on public.expenses as PERMISSIVE for DELETE to public
  using (has_permission(business_id, 'expenses'::text, 'delete'::text));

create policy expenses_insert_requires_permission on public.expenses as PERMISSIVE for INSERT to public
  with check (has_permission(business_id, 'expenses'::text, 'add'::text));

create policy expenses_select_requires_permission on public.expenses as PERMISSIVE for SELECT to public
  using (has_permission(business_id, 'expenses'::text, 'view'::text));

create policy expenses_update_requires_permission on public.expenses as PERMISSIVE for UPDATE to public
  using (has_permission(business_id, 'expenses'::text, 'edit'::text));

create policy inventory_select_requires_permission on public.inventory_transactions as PERMISSIVE for SELECT to public
  using (has_permission(business_id, 'inventory'::text, 'view'::text));

create policy order_items_select_requires_permission on public.order_items as PERMISSIVE for SELECT to public
  using ((order_id IN ( SELECT o.id
   FROM orders o
  WHERE has_permission(o.business_id, 'orders'::text, 'view'::text))));

create policy "Members can view their business's order payments" on public.order_payments as PERMISSIVE for SELECT to public
  using ((EXISTS ( SELECT 1
   FROM business_members
  WHERE ((business_members.business_id = order_payments.business_id) AND (business_members.user_id = auth.uid())))));

create policy orders_select_requires_permission on public.orders as PERMISSIVE for SELECT to public
  using (has_permission(business_id, 'orders'::text, 'view'::text));

create policy categories_delete_requires_permission on public.product_categories as PERMISSIVE for DELETE to public
  using (has_permission(business_id, 'products'::text, 'delete'::text));

create policy categories_insert_requires_permission on public.product_categories as PERMISSIVE for INSERT to public
  with check (has_permission(business_id, 'products'::text, 'add'::text));

create policy categories_select_requires_permission on public.product_categories as PERMISSIVE for SELECT to public
  using (has_permission(business_id, 'products'::text, 'view'::text));

create policy categories_update_requires_permission on public.product_categories as PERMISSIVE for UPDATE to public
  using (has_permission(business_id, 'products'::text, 'edit'::text));

create policy "members view products" on public.products as PERMISSIVE for SELECT to public
  using ((business_id IN ( SELECT business_members.business_id
   FROM business_members
  WHERE (business_members.user_id = auth.uid()))));

create policy "permitted delete products" on public.products as PERMISSIVE for DELETE to public
  using (has_permission(business_id, 'products'::text, 'delete'::text));

create policy "permitted update products" on public.products as PERMISSIVE for UPDATE to public
  using (has_permission(business_id, 'products'::text, 'edit'::text));

create policy products_insert_requires_permission on public.products as PERMISSIVE for INSERT to public
  with check (has_permission(business_id, 'products'::text, 'add'::text));

create policy "own profile read" on public.profiles as PERMISSIVE for SELECT to public
  using ((id = auth.uid()));

create policy "own profile update" on public.profiles as PERMISSIVE for UPDATE to public
  using ((id = auth.uid()))
  with check ((id = auth.uid()));

create policy "team members see each other profiles" on public.profiles as PERMISSIVE for SELECT to public
  using ((id IN ( SELECT bm2.user_id
   FROM (business_members bm1
     JOIN business_members bm2 ON ((bm1.business_id = bm2.business_id)))
  WHERE (bm1.user_id = auth.uid()))));

create policy "Members can view their business's refunds" on public.refunds as PERMISSIVE for SELECT to public
  using ((EXISTS ( SELECT 1
   FROM business_members bm
  WHERE ((bm.business_id = refunds.business_id) AND (bm.user_id = auth.uid())))));

create policy "Members can view return credit allocations" on public.return_credit_allocations as PERMISSIVE for SELECT to public
  using ((EXISTS ( SELECT 1
   FROM business_members bm
  WHERE ((bm.business_id = return_credit_allocations.business_id) AND (bm.user_id = auth.uid())))));

create policy return_items_select_business_members on public.return_items as PERMISSIVE for SELECT to public
  using ((EXISTS ( SELECT 1
   FROM (returns r
     JOIN business_members bm ON ((bm.business_id = r.business_id)))
  WHERE ((r.id = return_items.return_id) AND (bm.user_id = auth.uid())))));

create policy return_items_select_requires_permission on public.return_items as PERMISSIVE for SELECT to public
  using ((return_id IN ( SELECT r.id
   FROM returns r
  WHERE has_permission(r.business_id, 'returns'::text, 'view'::text))));

create policy returns_select_business_members on public.returns as PERMISSIVE for SELECT to public
  using ((EXISTS ( SELECT 1
   FROM business_members
  WHERE ((business_members.business_id = returns.business_id) AND (business_members.user_id = auth.uid())))));

create policy returns_select_requires_permission on public.returns as PERMISSIVE for SELECT to public
  using (has_permission(business_id, 'returns'::text, 'view'::text));

create policy "member reads subscription" on public.subscriptions as PERMISSIVE for SELECT to public
  using ((business_id IN ( SELECT business_members.business_id
   FROM business_members
  WHERE (business_members.user_id = auth.uid()))));

create policy "platform admins see all subscriptions" on public.subscriptions as PERMISSIVE for SELECT to public
  using ((EXISTS ( SELECT 1
   FROM profiles
  WHERE ((profiles.id = auth.uid()) AND (profiles.is_platform_admin = true)))));

create policy "Business logos are publicly readable" on storage.objects as PERMISSIVE for SELECT to public
  using ((bucket_id = 'business-logos'::text));

create policy "Members can update their business logo" on storage.objects as PERMISSIVE for UPDATE to public
  using (((bucket_id = 'business-logos'::text) AND (EXISTS ( SELECT 1
   FROM business_members
  WHERE ((business_members.user_id = auth.uid()) AND ((business_members.business_id)::text = (storage.foldername(objects.name))[1]))))));

create policy "Members can upload their business logo" on storage.objects as PERMISSIVE for INSERT to public
  with check (((bucket_id = 'business-logos'::text) AND (EXISTS ( SELECT 1
   FROM business_members
  WHERE ((business_members.user_id = auth.uid()) AND ((business_members.business_id)::text = (storage.foldername(objects.name))[1]))))));

-- ===== Triggers =====

CREATE TRIGGER on_auth_user_created AFTER INSERT ON auth.users FOR EACH ROW EXECUTE FUNCTION handle_new_user();
CREATE TRIGGER trg_set_order_cancelled_by BEFORE UPDATE ON public.orders FOR EACH ROW EXECUTE FUNCTION set_order_cancelled_by();
CREATE TRIGGER trg_prevent_delete_customer_with_balance BEFORE DELETE ON public.customers FOR EACH ROW EXECUTE FUNCTION prevent_delete_customer_with_balance();
CREATE TRIGGER trg_set_order_created_by BEFORE INSERT ON public.orders FOR EACH ROW EXECUTE FUNCTION set_order_created_by();
CREATE TRIGGER trg_prevent_self_admin_elevation BEFORE INSERT OR UPDATE ON public.profiles FOR EACH ROW EXECUTE FUNCTION prevent_self_admin_elevation();

-- ===== Storage buckets =====

insert into storage.buckets (id, name, public) values ('business-logos', 'business-logos', t) on conflict (id) do nothing;

-- ===== Grants =====

revoke all on all tables in schema public from anon, authenticated;

revoke execute on all functions in schema public from anon, public;

grant execute on all functions in schema public to authenticated;

revoke execute on function business_subscription_active(uuid) from authenticated;
revoke execute on function handle_new_user() from authenticated;
revoke execute on function prevent_self_admin_elevation() from authenticated;
revoke execute on function set_order_cancelled_by() from authenticated;
revoke execute on function set_order_created_by() from authenticated;

grant DELETE, INSERT, SELECT, UPDATE on public.active_sessions to authenticated;
grant DELETE, INSERT, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE on public.active_sessions to service_role;
grant DELETE, INSERT, SELECT, UPDATE on public.business_invitations to authenticated;
grant DELETE, INSERT, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE on public.business_invitations to service_role;
grant SELECT on public.business_members to authenticated;
grant DELETE, INSERT, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE on public.business_members to service_role;
grant SELECT on public.businesses to authenticated;
grant DELETE, INSERT, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE on public.businesses to service_role;
grant SELECT on public.customer_payments to authenticated;
grant DELETE, INSERT, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE on public.customer_payments to service_role;
grant DELETE, INSERT, SELECT, UPDATE on public.customers to authenticated;
grant DELETE, INSERT, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE on public.customers to service_role;
grant DELETE, INSERT, SELECT, UPDATE on public.expenses to authenticated;
grant DELETE, INSERT, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE on public.expenses to service_role;
grant SELECT on public.inventory_transactions to authenticated;
grant DELETE, INSERT, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE on public.inventory_transactions to service_role;
grant SELECT on public.order_items to authenticated;
grant DELETE, INSERT, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE on public.order_items to service_role;
grant SELECT on public.order_payments to authenticated;
grant DELETE, INSERT, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE on public.order_payments to service_role;
grant SELECT on public.orders to authenticated;
grant DELETE, INSERT, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE on public.orders to service_role;
grant DELETE, INSERT, SELECT, UPDATE on public.product_categories to authenticated;
grant DELETE, INSERT, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE on public.product_categories to service_role;
grant DELETE, INSERT, SELECT on public.products to authenticated;
grant DELETE, INSERT, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE on public.products to service_role;
grant SELECT on public.profiles to authenticated;
grant DELETE, INSERT, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE on public.profiles to service_role;
grant SELECT on public.refunds to authenticated;
grant DELETE, INSERT, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE on public.refunds to service_role;
grant SELECT on public.return_credit_allocations to authenticated;
grant DELETE, INSERT, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE on public.return_credit_allocations to service_role;
grant SELECT on public.return_items to authenticated;
grant DELETE, INSERT, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE on public.return_items to service_role;
grant SELECT on public.returns to authenticated;
grant DELETE, INSERT, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE on public.returns to service_role;
grant SELECT on public.subscriptions to authenticated;
grant DELETE, INSERT, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE on public.subscriptions to service_role;

grant UPDATE (address, category, currency, logo_url, name, phone, updated_at) on public.businesses to authenticated;
grant UPDATE (category_id, cost_price, description, is_active, low_stock_threshold, name, pack_price, selling_price, sku, updated_at) on public.products to authenticated;
grant UPDATE (full_name, updated_at) on public.profiles to authenticated;

-- ===== Admin web panel: subscription payments + overview (migrations 20261125215431, 20261125215459) =====

-- One subscription row per business (already true in the data; now enforced).
alter table public.subscriptions add constraint subscriptions_business_id_key unique (business_id);

-- Every renewal the platform admin records, so revenue is a real ledger
-- rather than a guess from the current monthly price.
create table public.subscription_payments (
  id uuid primary key default gen_random_uuid(),
  business_id uuid not null references public.businesses(id) on delete cascade,
  amount numeric(10,2) not null check (amount > 0),
  months integer not null default 1 check (months between 1 and 24),
  method text,
  reference text,
  new_expiry_date timestamptz not null,
  recorded_by uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now()
);
create index subscription_payments_business_id_idx on public.subscription_payments (business_id);
create index subscription_payments_created_at_idx on public.subscription_payments (created_at desc);

-- Only reachable through the admin RPCs below.
alter table public.subscription_payments enable row level security;
revoke all on public.subscription_payments from anon, authenticated;

create or replace function public.admin_business_overview()
 returns table(
   business_id uuid, business_name text, business_phone text, category text, created_at timestamptz,
   owner_name text, owner_email text,
   plan text, status text, amount numeric, max_users integer, start_date timestamptz, expiry_date timestamptz,
   member_count bigint, order_count bigint, orders_last_30d bigint, last_order_at timestamptz,
   total_paid numeric, last_payment_at timestamptz)
 language plpgsql
 security definer
 set search_path to 'public'
as $function$
begin
  if not exists (select 1 from profiles where id = auth.uid() and is_platform_admin = true) then
    raise exception 'Not authorized';
  end if;

  return query
  select
    b.id, b.name, b.phone, b.category, b.created_at,
    own.full_name, own.email,
    s.plan, s.status, s.amount, s.max_users, s.start_date, s.expiry_date,
    (select count(*) from business_members bm where bm.business_id = b.id),
    (select count(*) from orders o where o.business_id = b.id),
    (select count(*) from orders o where o.business_id = b.id and o.created_at > now() - interval '30 days'),
    (select max(o.created_at) from orders o where o.business_id = b.id),
    (select coalesce(sum(sp.amount), 0) from subscription_payments sp where sp.business_id = b.id),
    (select max(sp.created_at) from subscription_payments sp where sp.business_id = b.id)
  from businesses b
  left join lateral (
    select p.full_name, u.email::text as email
    from business_members bm
    join profiles p on p.id = bm.user_id
    join auth.users u on u.id = bm.user_id
    where bm.business_id = b.id and bm.role = 'Owner'
    order by bm.created_at
    limit 1
  ) own on true
  left join subscriptions s on s.business_id = b.id
  order by b.created_at desc;
end;
$function$;

-- Records a payment and extends the subscription in one step. Time still left
-- on the current period (trial or paid) is kept, not thrown away.


create or replace function public.admin_list_subscription_payments(p_limit integer default 200)
 returns table(
   id uuid, business_id uuid, business_name text, amount numeric, months integer,
   method text, reference text, new_expiry_date timestamptz, created_at timestamptz)
 language plpgsql
 security definer
 set search_path to 'public'
as $function$
begin
  if not exists (select 1 from profiles where id = auth.uid() and is_platform_admin = true) then
    raise exception 'Not authorized';
  end if;

  return query
  select sp.id, sp.business_id, b.name, sp.amount, sp.months, sp.method, sp.reference, sp.new_expiry_date, sp.created_at
  from subscription_payments sp
  join businesses b on b.id = sp.business_id
  order by sp.created_at desc
  limit least(greatest(coalesce(p_limit, 200), 1), 1000);
end;
$function$;

revoke execute on function public.admin_business_overview() from public, anon;
revoke execute on function public.admin_record_subscription_payment(uuid, numeric, integer, text, text) from public, anon;
revoke execute on function public.admin_list_subscription_payments(integer) from public, anon;
grant execute on function public.admin_business_overview() to authenticated;
grant execute on function public.admin_record_subscription_payment(uuid, numeric, integer, text, text) to authenticated;
grant execute on function public.admin_list_subscription_payments(integer) to authenticated;

-- The output column "id" shadowed profiles.id in the admin check.
create or replace function public.admin_list_subscription_payments(p_limit integer default 200)
 returns table(
   id uuid, business_id uuid, business_name text, amount numeric, months integer,
   method text, reference text, new_expiry_date timestamptz, created_at timestamptz)
 language plpgsql
 security definer
 set search_path to 'public'
as $function$
begin
  if not exists (select 1 from profiles pr where pr.id = auth.uid() and pr.is_platform_admin = true) then
    raise exception 'Not authorized';
  end if;

  return query
  select sp.id, sp.business_id, b.name, sp.amount, sp.months, sp.method, sp.reference, sp.new_expiry_date, sp.created_at
  from subscription_payments sp
  join businesses b on b.id = sp.business_id
  order by sp.created_at desc
  limit least(greatest(coalesce(p_limit, 200), 1), 1000);
end;
$function$;

-- ===== Offline sync idempotency (migration 20261129184918) =====

create table public.client_operations (
  business_id uuid not null references public.businesses(id) on delete cascade,
  client_ref text not null,
  kind text not null,
  result jsonb not null,
  created_at timestamptz not null default now(),
  primary key (business_id, client_ref)
);
alter table public.client_operations enable row level security;
revoke all on public.client_operations from anon, authenticated;

-- Customers created from the offline queue use the same idea via a column,
-- since they are inserted directly rather than through a function.
alter table public.customers add column client_ref text;
alter table public.customers add constraint customers_business_client_ref_key unique (business_id, client_ref);

-- ===== Admin: users and deletes =====


-- Deletes a business and everything in it (products, sales, customers,
-- payments, team links). The people stay as users.
create or replace function public.admin_delete_business(p_business_id uuid)
 returns void
 language plpgsql
 security definer
 set search_path to 'public'
as $function$
begin
  if not exists (select 1 from profiles where id = auth.uid() and is_platform_admin = true) then
    raise exception 'Not authorized';
  end if;
  if not exists (select 1 from businesses where id = p_business_id) then
    raise exception 'Business not found';
  end if;

  -- Rows that point at other rows of the same business without a cascade.
  delete from return_items ri using returns r where ri.return_id = r.id and r.business_id = p_business_id;
  delete from order_items oi using orders o where oi.order_id = o.id and o.business_id = p_business_id;
  -- Orders first, so the "customer still owes money" guard has nothing to block.
  delete from orders where business_id = p_business_id;
  delete from client_operations where business_id = p_business_id;
  delete from businesses where id = p_business_id;
end;
$function$;

-- Deletes a user's login. Their name is removed from records they created in
-- any business; the records themselves stay. Refused while they are the only
-- owner of a business, so no business is left without an owner.
create or replace function public.admin_delete_user(p_user_id uuid)
 returns void
 language plpgsql
 security definer
 set search_path to 'public', auth
as $function$
declare
  v_sole text;
begin
  if not exists (select 1 from profiles where id = auth.uid() and is_platform_admin = true) then
    raise exception 'Not authorized';
  end if;
  if p_user_id = auth.uid() then
    raise exception 'You cannot delete your own account here.';
  end if;
  if exists (select 1 from profiles where id = p_user_id and is_platform_admin = true) then
    raise exception 'Remove admin access before deleting this account.';
  end if;

  select string_agg(b.name, ', ') into v_sole
  from business_members bm join businesses b on b.id = bm.business_id
  where bm.user_id = p_user_id and bm.role = 'Owner'
    and not exists (
      select 1 from business_members o
      where o.business_id = bm.business_id and o.role = 'Owner' and o.user_id <> p_user_id
    );
  if v_sole is not null then
    raise exception 'SOLE_OWNER: This user is the only owner of: %. Delete those businesses first, or make someone else an owner.', v_sole;
  end if;

  update orders set created_by = null where created_by = p_user_id;
  update orders set cancelled_by = null where cancelled_by = p_user_id;
  update order_payments set received_by = null where received_by = p_user_id;
  update refunds set refunded_by = null where refunded_by = p_user_id;
  update returns set created_by = null where created_by = p_user_id;
  update customer_payments set created_by = null where created_by = p_user_id;
  update inventory_transactions set created_by = null where created_by = p_user_id;
  update business_invitations set invited_by = null where invited_by = p_user_id;

  -- profiles, memberships and sessions go with the login (cascades).
  delete from auth.users where id = p_user_id;
end;
$function$;

revoke execute on function public.admin_list_users() from anon;
revoke execute on function public.admin_delete_business(uuid) from anon;
revoke execute on function public.admin_delete_user(uuid) from anon;

-- ===== Purchases, app version and admin tools (20261202100000) =====
-- Suppliers and purchases for shops; app version reporting; and admin tools:
-- announcements, coupons, plan presets, business detail, usage stats,
-- changing a user's email, and suspending a business.

-- ===== Owners always have full access =====
-- Owners get every feature, including ones added after their business was
-- created (their stored permission list predates them).
create or replace function public.has_permission(p_business_id uuid, p_feature text, p_action text)
 returns boolean
 language sql
 stable security definer
 set search_path to 'public'
as $function$
  select exists (
    select 1 from business_members
    where business_id = p_business_id and user_id = auth.uid()
      and (role = 'Owner' or (permissions->p_feature->>p_action)::boolean is true)
  )
  and (p_action = 'view' or public.business_subscription_active(p_business_id));
$function$;

-- ===== Suppliers and purchases =====
alter table public.businesses add column if not exists next_purchase_number integer not null default 1;

create table if not exists public.suppliers (
  id uuid primary key default gen_random_uuid(),
  business_id uuid not null references public.businesses(id) on delete cascade,
  name text not null,
  phone text,
  notes text,
  created_at timestamptz not null default now()
);
create index if not exists suppliers_business_id_idx on public.suppliers (business_id);

create table if not exists public.purchases (
  id uuid primary key default gen_random_uuid(),
  business_id uuid not null references public.businesses(id) on delete cascade,
  supplier_id uuid references public.suppliers(id) on delete set null,
  purchase_number text not null,
  total numeric(12,2) not null default 0,
  amount_paid numeric(12,2) not null default 0,
  payment_method text not null default 'cash',
  notes text,
  created_at timestamptz not null default now(),
  created_by uuid references public.profiles(id) on delete set null
);
create index if not exists purchases_business_id_idx on public.purchases (business_id, created_at desc);
create index if not exists purchases_supplier_id_idx on public.purchases (supplier_id);

create table if not exists public.purchase_items (
  id uuid primary key default gen_random_uuid(),
  purchase_id uuid not null references public.purchases(id) on delete cascade,
  product_id uuid not null references public.products(id) on delete cascade,
  quantity numeric(10,3) not null check (quantity > 0),
  unit_cost numeric(12,4) not null check (unit_cost >= 0),
  subtotal numeric(12,2) not null
);
create index if not exists purchase_items_purchase_id_idx on public.purchase_items (purchase_id);

create table if not exists public.supplier_payments (
  id uuid primary key default gen_random_uuid(),
  business_id uuid not null references public.businesses(id) on delete cascade,
  supplier_id uuid not null references public.suppliers(id) on delete cascade,
  amount numeric(12,2) not null check (amount > 0),
  payment_method text not null default 'cash',
  notes text,
  created_at timestamptz not null default now(),
  created_by uuid references public.profiles(id) on delete set null
);
create index if not exists supplier_payments_supplier_id_idx on public.supplier_payments (supplier_id);

alter table public.suppliers enable row level security;
alter table public.purchases enable row level security;
alter table public.purchase_items enable row level security;
alter table public.supplier_payments enable row level security;

create policy suppliers_select on public.suppliers for select to authenticated
  using (has_permission(business_id, 'purchases', 'view'));
create policy suppliers_insert on public.suppliers for insert to authenticated
  with check (has_permission(business_id, 'purchases', 'add'));
create policy suppliers_update on public.suppliers for update to authenticated
  using (has_permission(business_id, 'purchases', 'add'));
create policy purchases_select on public.purchases for select to authenticated
  using (has_permission(business_id, 'purchases', 'view'));
create policy purchase_items_select on public.purchase_items for select to authenticated
  using (exists (select 1 from purchases p where p.id = purchase_id and has_permission(p.business_id, 'purchases', 'view')));
create policy supplier_payments_select on public.supplier_payments for select to authenticated
  using (has_permission(business_id, 'purchases', 'view'));

grant select, insert, update on public.suppliers to authenticated;
grant select on public.purchases, public.purchase_items, public.supplier_payments to authenticated;

-- Maal aaya: adds stock and moves each product's cost to the weighted
-- average of what was in stock and what just came in.
create or replace function public.create_purchase(
  p_business_id uuid, p_supplier_id uuid, p_items jsonb,
  p_amount_paid numeric default null, p_payment_method text default 'cash', p_notes text default null,
  p_new_supplier jsonb default null)
 returns jsonb
 language plpgsql
 security definer
 set search_path to 'public'
as $function$
declare
  v_supplier_id uuid := p_supplier_id;
  v_purchase_id uuid;
  v_number text;
  v_seq integer;
  v_total numeric := 0;
  v_paid numeric;
  v_item jsonb;
  v_items jsonb := '[]'::jsonb;
  v_new jsonb;
  v_product record;
  v_product_id uuid;
  v_qty numeric;
  v_cost numeric;
  v_sell numeric;
  v_line numeric;
  v_new_cost numeric;
  v_unit_type text;
  v_is_owner boolean;
begin
  if not has_permission(p_business_id, 'purchases', 'add') then
    raise exception 'You do not have permission to record purchases';
  end if;
  v_is_owner := is_business_owner(p_business_id);

  if p_items is null or jsonb_typeof(p_items) <> 'array' or jsonb_array_length(p_items) = 0 then
    raise exception 'PURCHASE_EMPTY: Add at least one product to the purchase.';
  end if;

  -- A new supplier typed on the purchase screen.
  if v_supplier_id is null and p_new_supplier is not null and coalesce(trim(p_new_supplier->>'name'), '') <> '' then
    insert into suppliers (business_id, name, phone)
    values (p_business_id, trim(p_new_supplier->>'name'), nullif(trim(p_new_supplier->>'phone'), ''))
    returning id into v_supplier_id;
  elsif v_supplier_id is not null and not exists (select 1 from suppliers where id = v_supplier_id and business_id = p_business_id) then
    raise exception 'Invalid supplier';
  end if;

  -- Check every line, create new products, and work out the total.
  for v_item in select * from jsonb_array_elements(p_items) loop
    v_qty := (v_item->>'quantity')::numeric;
    v_cost := (v_item->>'unit_cost')::numeric;
    v_new := v_item->'new_product';

    if v_new is not null and jsonb_typeof(v_new) = 'object' then
      if not v_is_owner and not has_permission(p_business_id, 'products', 'add') then
        raise exception 'PURCHASE_NO_PRODUCT_PERMISSION: You are not allowed to add new products.';
      end if;
      if coalesce(trim(v_new->>'name'), '') = '' then
        raise exception 'PURCHASE_BAD_PRODUCT: Enter a name for the new product.';
      end if;
      v_unit_type := coalesce(nullif(v_new->>'unit_type', ''), 'each');
      if v_unit_type not in ('each', 'weight') then
        raise exception 'PURCHASE_BAD_PRODUCT: A new product is sold by piece or by weight.';
      end if;
      v_sell := (v_new->>'selling_price')::numeric;
      if v_sell is null or v_sell < 0 then
        raise exception 'PURCHASE_BAD_PRODUCT: Enter the selling price of %.', trim(v_new->>'name');
      end if;
      if v_cost is null or v_cost < 0 then
        raise exception 'PURCHASE_BAD_COST: Enter the cost of %.', trim(v_new->>'name');
      end if;
      -- Stock starts at 0; this purchase adds it below.
      insert into products (business_id, name, selling_price, cost_price, stock_quantity, unit_type, unit)
      values (p_business_id, trim(v_new->>'name'), round(v_sell, 2), v_cost, 0, v_unit_type,
              case when v_unit_type = 'weight' then coalesce(nullif(v_new->>'unit', ''), 'kg') else null end)
      returning id into v_product_id;
    else
      v_product_id := (v_item->>'product_id')::uuid;
    end if;

    select name, unit_type into v_product from products where id = v_product_id and business_id = p_business_id;
    if not found then raise exception 'Invalid product in purchase'; end if;
    if v_qty is null or v_qty <= 0 then
      raise exception 'PURCHASE_BAD_QUANTITY: The quantity of % must be more than 0.', v_product.name;
    end if;
    if v_product.unit_type in ('each', 'pack') and v_qty <> trunc(v_qty) then
      raise exception 'PURCHASE_BAD_QUANTITY: % is counted in whole pieces, so its quantity can''t be %.', v_product.name, v_qty;
    end if;
    if v_cost is null or v_cost < 0 then
      raise exception 'PURCHASE_BAD_COST: Enter the cost of %.', v_product.name;
    end if;

    -- A new selling price for an existing product whose cost changed.
    v_sell := nullif(v_item->>'new_selling_price', '')::numeric;
    if v_new is null and v_sell is not null then
      if not v_is_owner and not has_permission(p_business_id, 'products', 'edit') then
        raise exception 'PURCHASE_NO_PRICE_PERMISSION: You are not allowed to change selling prices.';
      end if;
      if v_sell < 0 then raise exception 'PURCHASE_BAD_PRICE: The selling price of % can''t be less than 0.', v_product.name; end if;
      update products set selling_price = round(v_sell, 2), updated_at = now() where id = v_product_id;
    end if;

    v_total := v_total + round(v_qty * v_cost, 2);
    v_items := v_items || jsonb_build_object('product_id', v_product_id, 'quantity', v_qty, 'unit_cost', v_cost);
  end loop;

  v_paid := round(coalesce(p_amount_paid, v_total), 2);
  if v_paid < 0 or v_paid > v_total then
    raise exception 'PURCHASE_BAD_PAYMENT: The amount paid must be between 0 and the purchase total.';
  end if;
  if v_supplier_id is null and v_paid < v_total then
    raise exception 'PURCHASE_SUPPLIER_REQUIRED: Choose a supplier to buy on credit.';
  end if;

  update businesses set next_purchase_number = next_purchase_number + 1
  where id = p_business_id returning next_purchase_number - 1 into v_seq;
  v_number := 'PUR-' || lpad(v_seq::text, 4, '0');

  insert into purchases (business_id, supplier_id, purchase_number, total, amount_paid, payment_method, notes, created_by)
  values (p_business_id, v_supplier_id, v_number, v_total, v_paid, coalesce(nullif(p_payment_method, ''), 'cash'), nullif(trim(p_notes), ''), auth.uid())
  returning id into v_purchase_id;

  for v_item in select * from jsonb_array_elements(v_items) loop
    v_product_id := (v_item->>'product_id')::uuid;
    v_qty := (v_item->>'quantity')::numeric;
    v_cost := (v_item->>'unit_cost')::numeric;
    v_line := round(v_qty * v_cost, 2);
    select stock_quantity, cost_price into v_product from products where id = v_product_id for update;

    v_new_cost := case
      when v_product.stock_quantity > 0 then
        round((v_product.stock_quantity * v_product.cost_price + v_qty * v_cost) / (v_product.stock_quantity + v_qty), 4)
      else v_cost end;

    insert into purchase_items (purchase_id, product_id, quantity, unit_cost, subtotal)
    values (v_purchase_id, v_product_id, v_qty, v_cost, v_line);

    update products set stock_quantity = stock_quantity + v_qty, cost_price = v_new_cost, updated_at = now()
    where id = v_product_id;

    insert into inventory_transactions (business_id, product_id, type, quantity, previous_quantity, new_quantity, reason, reference_type, reference_id, created_by, unit_cost)
    values (p_business_id, v_product_id, 'purchase', v_qty, v_product.stock_quantity, v_product.stock_quantity + v_qty,
            'Purchase ' || v_number, 'purchase', v_purchase_id, auth.uid(), v_cost);
  end loop;

  return jsonb_build_object('purchase_id', v_purchase_id, 'purchase_number', v_number, 'total', v_total,
    'amount_paid', v_paid, 'supplier_id', v_supplier_id);
end;
$function$;

create or replace function public.get_suppliers_with_balance(p_business_id uuid)
 returns table(id uuid, name text, phone text, total_purchases numeric, total_paid numeric, balance numeric, last_purchase_at timestamptz)
 language plpgsql
 stable security definer
 set search_path to 'public'
as $function$
begin
  if not has_permission(p_business_id, 'purchases', 'view') then
    raise exception 'You do not have permission to view suppliers';
  end if;
  return query
  select s.id, s.name, s.phone,
    coalesce(pu.total, 0), coalesce(pu.paid, 0) + coalesce(sp.paid, 0),
    greatest(coalesce(pu.total, 0) - coalesce(pu.paid, 0) - coalesce(sp.paid, 0), 0),
    pu.last_at
  from suppliers s
  left join (select supplier_id, sum(total) as total, sum(amount_paid) as paid, max(created_at) as last_at
             from purchases where business_id = p_business_id group by supplier_id) pu on pu.supplier_id = s.id
  left join (select supplier_id, sum(amount) as paid from supplier_payments where business_id = p_business_id group by supplier_id) sp
    on sp.supplier_id = s.id
  where s.business_id = p_business_id
  order by s.name;
end;
$function$;

create or replace function public.record_supplier_payment(p_supplier_id uuid, p_amount numeric, p_payment_method text default 'cash', p_notes text default null)
 returns void
 language plpgsql
 security definer
 set search_path to 'public'
as $function$
declare
  v_business_id uuid;
  v_balance numeric;
begin
  select business_id into v_business_id from suppliers where id = p_supplier_id;
  if v_business_id is null then raise exception 'Supplier not found'; end if;
  if not has_permission(v_business_id, 'purchases', 'add') then
    raise exception 'You do not have permission to pay suppliers';
  end if;
  if p_amount is null or p_amount <= 0 then
    raise exception 'SUPPLIER_BAD_PAYMENT: Enter an amount more than 0.';
  end if;
  select balance into v_balance from get_suppliers_with_balance(v_business_id) where id = p_supplier_id;
  if round(p_amount, 2) > round(coalesce(v_balance, 0), 2) then
    raise exception 'SUPPLIER_OVERPAID: You only owe this supplier Rs. %.', round(coalesce(v_balance, 0), 2);
  end if;
  insert into supplier_payments (business_id, supplier_id, amount, payment_method, notes, created_by)
  values (v_business_id, p_supplier_id, round(p_amount, 2), coalesce(nullif(p_payment_method, ''), 'cash'), nullif(trim(p_notes), ''), auth.uid());
end;
$function$;

-- ===== Which app version each user runs =====
alter table public.profiles add column if not exists last_app_version text;
alter table public.profiles add column if not exists last_platform text;
alter table public.profiles add column if not exists last_seen_at timestamptz;

create or replace function public.report_app_client(p_version text, p_platform text)
 returns void
 language sql
 security definer
 set search_path to 'public'
as $function$
  update profiles set last_app_version = left(p_version, 40), last_platform = left(p_platform, 20), last_seen_at = now()
  where id = auth.uid();
$function$;

drop function if exists public.admin_list_users();
create function public.admin_list_users()
 returns table(
   user_id uuid, email text, full_name text, created_at timestamptz, last_sign_in_at timestamptz,
   email_confirmed boolean, is_platform_admin boolean, businesses jsonb,
   app_version text, platform text, last_seen_at timestamptz)
 language plpgsql
 stable security definer
 set search_path to 'public'
as $function$
begin
  if not exists (select 1 from profiles pr where pr.id = auth.uid() and pr.is_platform_admin = true) then
    raise exception 'Not authorized';
  end if;

  return query
  select u.id, u.email::text, p.full_name, u.created_at, u.last_sign_in_at,
    u.email_confirmed_at is not null, coalesce(p.is_platform_admin, false),
    coalesce((
      select jsonb_agg(jsonb_build_object('business_id', b.id, 'name', b.name, 'role', bm.role, 'joined_at', bm.created_at)
        order by b.name)
      from business_members bm join businesses b on b.id = bm.business_id
      where bm.user_id = u.id
    ), '[]'::jsonb),
    p.last_app_version, p.last_platform, p.last_seen_at
  from auth.users u
  left join profiles p on p.id = u.id
  order by u.created_at desc;
end;
$function$;
revoke execute on function public.admin_list_users() from anon;

-- ===== Admin: change a user's login email =====
create or replace function public.admin_update_user_email(p_user_id uuid, p_email text)
 returns void
 language plpgsql
 security definer
 set search_path to 'public', auth
as $function$
declare
  v_email text := lower(trim(p_email));
begin
  if not exists (select 1 from profiles where id = auth.uid() and is_platform_admin = true) then
    raise exception 'Not authorized';
  end if;
  if v_email !~ '^[^@\s]+@[^@\s]+\.[^@\s]+$' then
    raise exception 'EMAIL_INVALID: Enter a valid email address.';
  end if;
  if exists (select 1 from auth.users where lower(email) = v_email and id <> p_user_id) then
    raise exception 'EMAIL_TAKEN: Another account already uses this email.';
  end if;
  update auth.users set email = v_email, email_confirmed_at = coalesce(email_confirmed_at, now()), updated_at = now()
  where id = p_user_id;
  if not found then raise exception 'User not found'; end if;
  update auth.identities set identity_data = jsonb_set(identity_data, '{email}', to_jsonb(v_email)), updated_at = now()
  where user_id = p_user_id and provider = 'email';
end;
$function$;
revoke execute on function public.admin_update_user_email(uuid, text) from anon;

-- ===== Announcements shown on every business's dashboard =====
create table if not exists public.announcements (
  id uuid primary key default gen_random_uuid(),
  title text not null,
  body text,
  active boolean not null default true,
  expires_at timestamptz,
  created_at timestamptz not null default now()
);
alter table public.announcements enable row level security;
create policy announcements_read on public.announcements for select to authenticated
  using (active and (expires_at is null or expires_at > now()));
grant select on public.announcements to authenticated;

create or replace function public.admin_list_announcements()
 returns setof public.announcements
 language plpgsql stable security definer set search_path to 'public'
as $function$
begin
  if not exists (select 1 from profiles where id = auth.uid() and is_platform_admin = true) then raise exception 'Not authorized'; end if;
  return query select * from announcements order by created_at desc;
end;
$function$;

create or replace function public.admin_save_announcement(p_id uuid, p_title text, p_body text, p_active boolean, p_expires_at timestamptz)
 returns uuid
 language plpgsql security definer set search_path to 'public'
as $function$
declare v_id uuid;
begin
  if not exists (select 1 from profiles where id = auth.uid() and is_platform_admin = true) then raise exception 'Not authorized'; end if;
  if coalesce(trim(p_title), '') = '' then raise exception 'Title is required'; end if;
  if p_id is null then
    insert into announcements (title, body, active, expires_at) values (trim(p_title), nullif(trim(p_body), ''), coalesce(p_active, true), p_expires_at)
    returning id into v_id;
  else
    update announcements set title = trim(p_title), body = nullif(trim(p_body), ''), active = coalesce(p_active, true), expires_at = p_expires_at
    where id = p_id returning id into v_id;
  end if;
  return v_id;
end;
$function$;

create or replace function public.admin_delete_announcement(p_id uuid)
 returns void
 language plpgsql security definer set search_path to 'public'
as $function$
begin
  if not exists (select 1 from profiles where id = auth.uid() and is_platform_admin = true) then raise exception 'Not authorized'; end if;
  delete from announcements where id = p_id;
end;
$function$;

-- ===== Plan presets (quick fill for seats and price) =====
create table if not exists public.plan_presets (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  seats integer not null check (seats > 0),
  price numeric(10,2) not null check (price >= 0),
  created_at timestamptz not null default now()
);
alter table public.plan_presets enable row level security;

create or replace function public.admin_list_plan_presets()
 returns setof public.plan_presets
 language plpgsql stable security definer set search_path to 'public'
as $function$
begin
  if not exists (select 1 from profiles where id = auth.uid() and is_platform_admin = true) then raise exception 'Not authorized'; end if;
  return query select * from plan_presets order by seats, price;
end;
$function$;

create or replace function public.admin_save_plan_preset(p_id uuid, p_name text, p_seats integer, p_price numeric)
 returns uuid
 language plpgsql security definer set search_path to 'public'
as $function$
declare v_id uuid;
begin
  if not exists (select 1 from profiles where id = auth.uid() and is_platform_admin = true) then raise exception 'Not authorized'; end if;
  if p_id is null then
    insert into plan_presets (name, seats, price) values (trim(p_name), p_seats, p_price) returning id into v_id;
  else
    update plan_presets set name = trim(p_name), seats = p_seats, price = p_price where id = p_id returning id into v_id;
  end if;
  return v_id;
end;
$function$;

create or replace function public.admin_delete_plan_preset(p_id uuid)
 returns void
 language plpgsql security definer set search_path to 'public'
as $function$
begin
  if not exists (select 1 from profiles where id = auth.uid() and is_platform_admin = true) then raise exception 'Not authorized'; end if;
  delete from plan_presets where id = p_id;
end;
$function$;

-- ===== Coupons for subscription payments =====
create table if not exists public.coupons (
  code text primary key,
  percent_off numeric(5,2) check (percent_off is null or (percent_off > 0 and percent_off <= 100)),
  amount_off numeric(10,2) check (amount_off is null or amount_off > 0),
  max_uses integer check (max_uses is null or max_uses > 0),
  used_count integer not null default 0,
  expires_at timestamptz,
  active boolean not null default true,
  note text,
  created_at timestamptz not null default now(),
  check (percent_off is not null or amount_off is not null)
);
alter table public.coupons enable row level security;

alter table public.subscription_payments add column if not exists coupon_code text;
alter table public.subscription_payments add column if not exists discount_amount numeric(10,2) not null default 0;

create or replace function public.admin_list_coupons()
 returns setof public.coupons
 language plpgsql stable security definer set search_path to 'public'
as $function$
begin
  if not exists (select 1 from profiles where id = auth.uid() and is_platform_admin = true) then raise exception 'Not authorized'; end if;
  return query select * from coupons order by created_at desc;
end;
$function$;

create or replace function public.admin_save_coupon(p_code text, p_percent_off numeric, p_amount_off numeric, p_max_uses integer, p_expires_at timestamptz, p_active boolean, p_note text)
 returns void
 language plpgsql security definer set search_path to 'public'
as $function$
declare v_code text := upper(trim(p_code));
begin
  if not exists (select 1 from profiles where id = auth.uid() and is_platform_admin = true) then raise exception 'Not authorized'; end if;
  if v_code !~ '^[A-Z0-9_-]{3,30}$' then raise exception 'Use 3 to 30 letters, numbers, - or _ for the code.'; end if;
  insert into coupons (code, percent_off, amount_off, max_uses, expires_at, active, note)
  values (v_code, p_percent_off, p_amount_off, p_max_uses, p_expires_at, coalesce(p_active, true), nullif(trim(p_note), ''))
  on conflict (code) do update set percent_off = excluded.percent_off, amount_off = excluded.amount_off,
    max_uses = excluded.max_uses, expires_at = excluded.expires_at, active = excluded.active, note = excluded.note;
end;
$function$;

create or replace function public.admin_delete_coupon(p_code text)
 returns void
 language plpgsql security definer set search_path to 'public'
as $function$
begin
  if not exists (select 1 from profiles where id = auth.uid() and is_platform_admin = true) then raise exception 'Not authorized'; end if;
  delete from coupons where code = upper(trim(p_code));
end;
$function$;

drop function if exists public.admin_record_subscription_payment(uuid, numeric, integer, text, text);
create function public.admin_record_subscription_payment(
  p_business_id uuid,
  p_amount numeric,
  p_months integer default 1,
  p_method text default null,
  p_reference text default null,
  p_coupon_code text default null,
  p_discount numeric default 0)
 returns timestamptz
 language plpgsql
 security definer
 set search_path to 'public'
as $function$
declare
  v_sub subscriptions%rowtype;
  v_new_expiry timestamptz;
  v_coupon coupons%rowtype;
  v_code text := nullif(upper(trim(p_coupon_code)), '');
begin
  if not exists (select 1 from profiles where id = auth.uid() and is_platform_admin = true) then
    raise exception 'Not authorized';
  end if;
  if p_amount is null or p_amount <= 0 then
    raise exception 'Amount must be more than zero';
  end if;
  if p_months is null or p_months < 1 or p_months > 24 then
    raise exception 'Months must be between 1 and 24';
  end if;

  if v_code is not null then
    select * into v_coupon from coupons where code = v_code for update;
    if not found or not v_coupon.active then raise exception 'COUPON_INVALID: This coupon does not exist or is turned off.'; end if;
    if v_coupon.expires_at is not null and v_coupon.expires_at < now() then raise exception 'COUPON_EXPIRED: This coupon has expired.'; end if;
    if v_coupon.max_uses is not null and v_coupon.used_count >= v_coupon.max_uses then raise exception 'COUPON_USED_UP: This coupon has been used the maximum number of times.'; end if;
    update coupons set used_count = used_count + 1 where code = v_code;
  end if;

  select * into v_sub from subscriptions where business_id = p_business_id for update;
  if not found then
    raise exception 'This business has no subscription record';
  end if;

  v_new_expiry := greatest(coalesce(v_sub.expiry_date, now()), now()) + make_interval(months => p_months);

  update subscriptions
  set status = 'active',
      expiry_date = v_new_expiry,
      start_date = coalesce(start_date, now()),
      amount = round((p_amount + coalesce(p_discount, 0)) / p_months, 2),
      updated_at = now()
  where id = v_sub.id;

  insert into subscription_payments (business_id, amount, months, method, reference, new_expiry_date, recorded_by, coupon_code, discount_amount)
  values (p_business_id, p_amount, p_months, nullif(trim(p_method), ''), nullif(trim(p_reference), ''), v_new_expiry, auth.uid(), v_code, greatest(coalesce(p_discount, 0), 0));

  return v_new_expiry;
end;
$function$;
revoke execute on function public.admin_record_subscription_payment(uuid, numeric, integer, text, text, text, numeric) from public, anon;
grant execute on function public.admin_record_subscription_payment(uuid, numeric, integer, text, text, text, numeric) to authenticated;

-- ===== Admin: what's inside one business =====
create or replace function public.admin_business_detail(p_business_id uuid)
 returns jsonb
 language plpgsql
 stable security definer
 set search_path to 'public'
as $function$
declare v jsonb;
begin
  if not exists (select 1 from profiles where id = auth.uid() and is_platform_admin = true) then raise exception 'Not authorized'; end if;
  select jsonb_build_object(
    'products', (select count(*) from products where business_id = p_business_id and is_active),
    'low_stock', (select count(*) from products where business_id = p_business_id and is_active and stock_quantity <= low_stock_threshold),
    'customers', (select count(*) from customers where business_id = p_business_id),
    'suppliers', (select count(*) from suppliers where business_id = p_business_id),
    'sales_30d', (select coalesce(sum(total), 0) from orders where business_id = p_business_id and status = 'completed' and created_at > now() - interval '30 days'),
    'sales_all', (select coalesce(sum(total), 0) from orders where business_id = p_business_id and status = 'completed'),
    'returns_30d', (select coalesce(sum(net_amount), 0) from returns where business_id = p_business_id and created_at > now() - interval '30 days'),
    'expenses_30d', (select coalesce(sum(amount), 0) from expenses where business_id = p_business_id and date > current_date - 30),
    'receivables', (select coalesce(sum(greatest(total - amount_paid - credited_amount, 0)), 0) from orders where business_id = p_business_id and status = 'completed'),
    'purchases_30d', (select coalesce(sum(total), 0) from purchases where business_id = p_business_id and created_at > now() - interval '30 days'),
    'recent_orders', coalesce((select jsonb_agg(t) from (
        select o.order_number, o.total, o.status, o.created_at, c.name as customer
        from orders o left join customers c on c.id = o.customer_id
        where o.business_id = p_business_id order by o.created_at desc limit 8) t), '[]'::jsonb)
  ) into v;
  return v;
end;
$function$;

-- ===== Admin: how much the app is used =====
create or replace function public.admin_usage_stats()
 returns jsonb
 language plpgsql
 stable security definer
 set search_path to 'public'
as $function$
declare v jsonb;
begin
  if not exists (select 1 from profiles where id = auth.uid() and is_platform_admin = true) then raise exception 'Not authorized'; end if;
  select jsonb_build_object(
    'daily', coalesce((select jsonb_agg(t order by t.day) from (
        select d::date as day,
          (select count(distinct business_id) from orders o where (o.created_at at time zone 'Asia/Karachi')::date = d::date) as businesses,
          (select count(*) from orders o where (o.created_at at time zone 'Asia/Karachi')::date = d::date) as orders
        from generate_series((now() at time zone 'Asia/Karachi')::date - 29, (now() at time zone 'Asia/Karachi')::date, interval '1 day') d) t), '[]'::jsonb),
    'businesses', (select count(*) from businesses),
    'active_7d', (select count(distinct business_id) from orders where created_at > now() - interval '7 days'),
    'active_30d', (select count(distinct business_id) from orders where created_at > now() - interval '30 days'),
    'ever_paid', (select count(distinct business_id) from subscription_payments),
    'paying_now', (select count(*) from subscriptions where status = 'active' and (expiry_date is null or expiry_date > now())),
    'trial_now', (select count(*) from subscriptions where status = 'trial' and (expiry_date is null or expiry_date > now())),
    'churned', (select count(*) from subscriptions s where (s.status = 'expired' or (s.expiry_date is not null and s.expiry_date < now() - interval '7 days'))
                  and exists (select 1 from subscription_payments sp where sp.business_id = s.business_id)),
    'trial_lapsed', (select count(*) from subscriptions s where s.expiry_date is not null and s.expiry_date < now()
                  and not exists (select 1 from subscription_payments sp where sp.business_id = s.business_id))
  ) into v;
  return v;
end;
$function$;

revoke execute on function public.admin_business_detail(uuid) from anon;
revoke execute on function public.admin_usage_stats() from anon;
revoke execute on function public.admin_list_announcements() from anon;
revoke execute on function public.admin_save_announcement(uuid, text, text, boolean, timestamptz) from anon;
revoke execute on function public.admin_delete_announcement(uuid) from anon;
revoke execute on function public.admin_list_plan_presets() from anon;
revoke execute on function public.admin_save_plan_preset(uuid, text, integer, numeric) from anon;
revoke execute on function public.admin_delete_plan_preset(uuid) from anon;
revoke execute on function public.admin_list_coupons() from anon;
revoke execute on function public.admin_save_coupon(text, numeric, numeric, integer, timestamptz, boolean, text) from anon;
revoke execute on function public.admin_delete_coupon(text) from anon;

-- ===== Migration 20261202130000_purchase_discounts_and_bonus =====
-- Supplier discounts and bonus stock on purchases:
-- * a discount on the whole bill (Rs or %), spread over the lines by value
-- * a discount on one line (Rs or %)
-- * free / bonus quantity on a line ("12 + 1 free"): added to stock, not paid for
-- Each product's cost becomes what was really paid per unit received.

alter table public.purchases add column if not exists subtotal numeric(12,2);
alter table public.purchases add column if not exists discount_type text not null default 'flat';
alter table public.purchases add column if not exists discount_value numeric(12,2) not null default 0;
alter table public.purchases add column if not exists discount_amount numeric(12,2) not null default 0;

alter table public.purchase_items add column if not exists free_quantity numeric(10,3) not null default 0;
alter table public.purchase_items add column if not exists list_unit_cost numeric(12,4);
alter table public.purchase_items add column if not exists discount_amount numeric(12,2) not null default 0;

drop function if exists public.create_purchase(uuid, uuid, jsonb, numeric, text, text, jsonb);

-- Items: {"product_id" | "new_product", "quantity", "unit_cost", "free_quantity"?,
--         "discount_type"?: "flat"|"percentage", "discount_value"?, "new_selling_price"?}
create or replace function public.create_purchase(
  p_business_id uuid, p_supplier_id uuid, p_items jsonb,
  p_amount_paid numeric default null, p_payment_method text default 'cash', p_notes text default null,
  p_new_supplier jsonb default null,
  p_discount_type text default 'flat', p_discount_value numeric default 0)
 returns jsonb
 language plpgsql
 security definer
 set search_path to 'public'
as $function$
declare
  v_supplier_id uuid := p_supplier_id;
  v_purchase_id uuid;
  v_number text;
  v_seq integer;
  v_subtotal numeric := 0;
  v_bill_discount numeric := 0;
  v_total numeric;
  v_paid numeric;
  v_item jsonb;
  v_items jsonb := '[]'::jsonb;
  v_new jsonb;
  v_product record;
  v_product_id uuid;
  v_qty numeric;
  v_free numeric;
  v_cost numeric;
  v_sell numeric;
  v_gross numeric;
  v_line_discount numeric;
  v_dvalue numeric;
  v_net numeric;
  v_final numeric;
  v_allocated numeric := 0;
  v_count integer;
  v_i integer := 0;
  v_received numeric;
  v_unit_cost numeric;
  v_new_cost numeric;
  v_unit_type text;
  v_pack_size numeric;
  v_pack_price numeric;
  v_is_owner boolean;
begin
  if not has_permission(p_business_id, 'purchases', 'add') then
    raise exception 'You do not have permission to record purchases';
  end if;
  v_is_owner := is_business_owner(p_business_id);

  if p_items is null or jsonb_typeof(p_items) <> 'array' or jsonb_array_length(p_items) = 0 then
    raise exception 'PURCHASE_EMPTY: Add at least one product to the purchase.';
  end if;

  if v_supplier_id is null and p_new_supplier is not null and coalesce(trim(p_new_supplier->>'name'), '') <> '' then
    insert into suppliers (business_id, name, phone)
    values (p_business_id, trim(p_new_supplier->>'name'), nullif(trim(p_new_supplier->>'phone'), ''))
    returning id into v_supplier_id;
  elsif v_supplier_id is not null and not exists (select 1 from suppliers where id = v_supplier_id and business_id = p_business_id) then
    raise exception 'Invalid supplier';
  end if;

  -- Pass 1: check lines, create new products, apply line discounts.
  for v_item in select * from jsonb_array_elements(p_items) loop
    v_qty := (v_item->>'quantity')::numeric;
    v_free := coalesce(nullif(v_item->>'free_quantity', '')::numeric, 0);
    v_cost := (v_item->>'unit_cost')::numeric;
    v_new := v_item->'new_product';

    if v_new is not null and jsonb_typeof(v_new) = 'object' then
      if not v_is_owner and not has_permission(p_business_id, 'products', 'add') then
        raise exception 'PURCHASE_NO_PRODUCT_PERMISSION: You are not allowed to add new products.';
      end if;
      if coalesce(trim(v_new->>'name'), '') = '' then
        raise exception 'PURCHASE_BAD_PRODUCT: Enter a name for the new product.';
      end if;
      v_unit_type := coalesce(nullif(v_new->>'unit_type', ''), 'each');
      if v_unit_type not in ('each', 'weight', 'pack') then
        raise exception 'PURCHASE_BAD_PRODUCT: A new product is sold by piece, weight or pack.';
      end if;
      v_pack_size := null;
      v_pack_price := null;
      if v_unit_type = 'pack' then
        v_pack_size := (v_new->>'pack_size')::numeric;
        v_pack_price := (v_new->>'pack_price')::numeric;
        if v_pack_size is null or v_pack_size <= 0 or v_pack_size <> trunc(v_pack_size) then
          raise exception 'PURCHASE_BAD_PRODUCT: Enter how many units are in one pack of %.', trim(v_new->>'name');
        end if;
        if v_pack_price is null or v_pack_price < 0 then
          raise exception 'PURCHASE_BAD_PRODUCT: Enter the price of a full pack of %.', trim(v_new->>'name');
        end if;
        if coalesce(trim(v_new->>'unit'), '') = '' then
          raise exception 'PURCHASE_BAD_PRODUCT: Enter the unit name of %, e.g. tablet.', trim(v_new->>'name');
        end if;
      end if;
      v_sell := (v_new->>'selling_price')::numeric;
      if v_sell is null or v_sell < 0 then
        raise exception 'PURCHASE_BAD_PRODUCT: Enter the selling price of %.', trim(v_new->>'name');
      end if;
      if v_cost is null or v_cost < 0 then
        raise exception 'PURCHASE_BAD_COST: Enter the cost of %.', trim(v_new->>'name');
      end if;
      insert into products (business_id, name, selling_price, cost_price, stock_quantity, unit_type, unit, pack_size, pack_price)
      values (p_business_id, trim(v_new->>'name'), round(v_sell, 2), v_cost, 0, v_unit_type,
              case when v_unit_type = 'weight' then coalesce(nullif(v_new->>'unit', ''), 'kg')
                   when v_unit_type = 'pack' then trim(v_new->>'unit') else null end,
              v_pack_size, round(v_pack_price, 2))
      returning id into v_product_id;
    else
      v_product_id := (v_item->>'product_id')::uuid;
    end if;

    select name, unit_type into v_product from products where id = v_product_id and business_id = p_business_id;
    if not found then raise exception 'Invalid product in purchase'; end if;
    if v_qty is null or v_qty <= 0 then
      raise exception 'PURCHASE_BAD_QUANTITY: The quantity of % must be more than 0.', v_product.name;
    end if;
    if v_free < 0 then
      raise exception 'PURCHASE_BAD_QUANTITY: The free quantity of % can''t be less than 0.', v_product.name;
    end if;
    if v_product.unit_type in ('each', 'pack') and (v_qty <> trunc(v_qty) or v_free <> trunc(v_free)) then
      raise exception 'PURCHASE_BAD_QUANTITY: % is counted in whole pieces.', v_product.name;
    end if;
    if v_cost is null or v_cost < 0 then
      raise exception 'PURCHASE_BAD_COST: Enter the cost of %.', v_product.name;
    end if;

    v_sell := nullif(v_item->>'new_selling_price', '')::numeric;
    if v_new is null and v_sell is not null then
      if not v_is_owner and not has_permission(p_business_id, 'products', 'edit') then
        raise exception 'PURCHASE_NO_PRICE_PERMISSION: You are not allowed to change selling prices.';
      end if;
      if v_sell < 0 then raise exception 'PURCHASE_BAD_PRICE: The selling price of % can''t be less than 0.', v_product.name; end if;
      update products set selling_price = round(v_sell, 2), updated_at = now() where id = v_product_id;
    end if;

    v_gross := round(v_qty * v_cost, 2);
    v_dvalue := coalesce(nullif(v_item->>'discount_value', '')::numeric, 0);
    if v_dvalue < 0 then
      raise exception 'PURCHASE_BAD_DISCOUNT: The discount on % can''t be less than 0.', v_product.name;
    end if;
    if coalesce(v_item->>'discount_type', 'flat') = 'percentage' then
      if v_dvalue > 100 then raise exception 'PURCHASE_BAD_DISCOUNT: The discount on % can''t be more than 100%%.', v_product.name; end if;
      v_line_discount := round(v_gross * v_dvalue / 100, 2);
    else
      if v_dvalue > v_gross then raise exception 'PURCHASE_BAD_DISCOUNT: The discount on % is more than its amount.', v_product.name; end if;
      v_line_discount := round(v_dvalue, 2);
    end if;
    v_net := v_gross - v_line_discount;
    v_subtotal := v_subtotal + v_net;

    v_items := v_items || jsonb_build_object('product_id', v_product_id, 'quantity', v_qty, 'free', v_free,
      'list_cost', v_cost, 'net', v_net, 'line_discount', v_line_discount);
  end loop;

  -- Discount on the whole bill.
  p_discount_value := coalesce(p_discount_value, 0);
  if p_discount_value < 0 then raise exception 'PURCHASE_BAD_DISCOUNT: The bill discount can''t be less than 0.'; end if;
  if coalesce(p_discount_type, 'flat') = 'percentage' then
    if p_discount_value > 100 then raise exception 'PURCHASE_BAD_DISCOUNT: The bill discount can''t be more than 100%%.'; end if;
    v_bill_discount := round(v_subtotal * p_discount_value / 100, 2);
  else
    if p_discount_value > v_subtotal then raise exception 'PURCHASE_BAD_DISCOUNT: The bill discount is more than the bill.'; end if;
    v_bill_discount := round(p_discount_value, 2);
  end if;
  v_total := v_subtotal - v_bill_discount;

  v_paid := round(coalesce(p_amount_paid, v_total), 2);
  if v_paid < 0 or v_paid > v_total then
    raise exception 'PURCHASE_BAD_PAYMENT: The amount paid must be between 0 and the bill total.';
  end if;
  if v_supplier_id is null and v_paid < v_total then
    raise exception 'PURCHASE_SUPPLIER_REQUIRED: Choose a supplier to buy on credit.';
  end if;

  update businesses set next_purchase_number = next_purchase_number + 1
  where id = p_business_id returning next_purchase_number - 1 into v_seq;
  v_number := 'PUR-' || lpad(v_seq::text, 4, '0');

  insert into purchases (business_id, supplier_id, purchase_number, subtotal, discount_type, discount_value, discount_amount,
                         total, amount_paid, payment_method, notes, created_by)
  values (p_business_id, v_supplier_id, v_number, v_subtotal, coalesce(p_discount_type, 'flat'), p_discount_value, v_bill_discount,
          v_total, v_paid, coalesce(nullif(p_payment_method, ''), 'cash'), nullif(trim(p_notes), ''), auth.uid())
  returning id into v_purchase_id;

  -- Pass 2: spread the bill discount by line value, then stock and cost.
  v_count := jsonb_array_length(v_items);
  for v_item in select * from jsonb_array_elements(v_items) loop
    v_i := v_i + 1;
    v_product_id := (v_item->>'product_id')::uuid;
    v_qty := (v_item->>'quantity')::numeric;
    v_free := (v_item->>'free')::numeric;
    v_net := (v_item->>'net')::numeric;
    if v_i = v_count then
      v_final := v_net - (v_bill_discount - v_allocated);
    else
      v_final := case when v_subtotal > 0 then round(v_net - v_bill_discount * v_net / v_subtotal, 2) else v_net end;
      v_allocated := v_allocated + (v_net - v_final);
    end if;
    v_received := v_qty + v_free;
    v_unit_cost := round(v_final / v_received, 4);

    select stock_quantity, cost_price into v_product from products where id = v_product_id for update;
    v_new_cost := case
      when v_product.stock_quantity > 0 then
        round((v_product.stock_quantity * v_product.cost_price + v_final) / (v_product.stock_quantity + v_received), 4)
      else v_unit_cost end;

    insert into purchase_items (purchase_id, product_id, quantity, unit_cost, subtotal, free_quantity, list_unit_cost, discount_amount)
    values (v_purchase_id, v_product_id, v_received, v_unit_cost, v_final, v_free, (v_item->>'list_cost')::numeric,
            (v_item->>'line_discount')::numeric + (v_net - v_final));

    update products set stock_quantity = stock_quantity + v_received, cost_price = v_new_cost, updated_at = now()
    where id = v_product_id;

    insert into inventory_transactions (business_id, product_id, type, quantity, previous_quantity, new_quantity, reason, reference_type, reference_id, created_by, unit_cost)
    values (p_business_id, v_product_id, 'purchase', v_received, v_product.stock_quantity, v_product.stock_quantity + v_received,
            'Purchase ' || v_number, 'purchase', v_purchase_id, auth.uid(), v_unit_cost);
  end loop;

  return jsonb_build_object('purchase_id', v_purchase_id, 'purchase_number', v_number, 'subtotal', v_subtotal,
    'discount', v_bill_discount, 'total', v_total, 'amount_paid', v_paid, 'supplier_id', v_supplier_id);
end;
$function$;

-- ===== Migration 20261203100000_team_controls_and_supplier_tools =====
-- Team controls (payment permission, cost visibility, cancel limit, activity
-- log), customer credit limits, and supplier tools (cancel a purchase,
-- return stock to a supplier, edit/delete suppliers).

-- ===== Member flags under permissions.sales =====
-- Owners always pass; everyone else needs the flag set to true.
create or replace function public.member_flag(p_business_id uuid, p_flag text)
 returns boolean
 language sql
 stable security definer
 set search_path to 'public'
as $function$
  select exists (
    select 1 from business_members
    where business_id = p_business_id and user_id = auth.uid()
      and (role = 'Owner' or (permissions->'sales'->>p_flag)::boolean is true)
  );
$function$;

-- ===== Cost prices: an explicit "sees cost and profit" flag =====
-- Members who could see costs before keep seeing them.
update business_members
set permissions = jsonb_set(coalesce(permissions, '{}'::jsonb), '{sales,view_costs}', 'true'::jsonb, true)
where role <> 'Owner'
  and ((permissions->'products'->>'edit')::boolean is true
    or (permissions->'inventory'->>'edit')::boolean is true
    or (permissions->'reports'->>'view')::boolean is true)
  and permissions ? 'sales';
update business_members
set permissions = coalesce(permissions, '{}'::jsonb) || jsonb_build_object('sales', jsonb_build_object('view_costs', true))
where role <> 'Owner'
  and ((permissions->'products'->>'edit')::boolean is true
    or (permissions->'inventory'->>'edit')::boolean is true
    or (permissions->'reports'->>'view')::boolean is true)
  and not (permissions ? 'sales');

create or replace function public.can_view_costs(p_business_id uuid)
 returns boolean
 language sql
 stable security definer
 set search_path to 'public'
as $function$
  select public.member_flag(p_business_id, 'view_costs');
$function$;

-- ===== Receiving udhaar payments: its own permission =====
-- "sales.receive_payments", or the older "orders.edit" which used to cover it.
create or replace function public.record_customer_payment(p_customer_id uuid, p_amount numeric, p_payment_method text default 'cash'::text, p_client_ref text default null)
 returns void
 language plpgsql
 security definer
 set search_path to 'public'
as $function$
declare
  v_business_id uuid;
  v_remaining numeric := round(p_amount, 2);
  v_total_due numeric;
  v_order record;
  v_apply numeric;
begin
  select business_id into v_business_id from customers where id = p_customer_id;

  if v_business_id is null then
    raise exception 'Customer not found';
  end if;

  if not (has_permission(v_business_id, 'orders', 'edit')
          or (member_flag(v_business_id, 'receive_payments') and business_subscription_active(v_business_id))) then
    raise exception 'You do not have permission to record payments';
  end if;

  if p_client_ref is not null and exists (
    select 1 from client_operations where business_id = v_business_id and client_ref = p_client_ref
  ) then
    return;
  end if;

  if p_amount <= 0 then
    raise exception 'Payment amount must be greater than 0';
  end if;

  select coalesce(sum(total - amount_paid - credited_amount), 0) into v_total_due
  from orders where customer_id = p_customer_id and status = 'completed'
    and total - amount_paid - credited_amount > 0;

  if v_remaining > round(v_total_due, 2) then
    raise exception 'Amount exceeds the outstanding balance of %', v_total_due;
  end if;

  for v_order in
    select id, total - amount_paid - credited_amount as due
    from orders
    where customer_id = p_customer_id and status = 'completed'
      and total - amount_paid - credited_amount > 0
    order by created_at asc
  loop
    exit when v_remaining <= 0;
    v_apply := least(v_remaining, v_order.due);
    update orders set amount_paid = amount_paid + v_apply, updated_at = now() where id = v_order.id;
    insert into order_payments (business_id, order_id, customer_id, amount, payment_method, received_by)
    values (v_business_id, v_order.id, p_customer_id, v_apply, coalesce(p_payment_method, 'cash'), auth.uid());
    v_remaining := v_remaining - v_apply;
  end loop;

  if p_client_ref is not null then
    insert into client_operations (business_id, client_ref, kind, result)
    values (v_business_id, p_client_ref, 'customer_payment', jsonb_build_object('amount', round(p_amount, 2)));
  end if;
end;
$function$;

-- ===== Cancelling orders: optionally only today's =====
create or replace function public.app_cancel_order(p_order_id uuid, p_reason text default 'Order cancelled'::text)
 returns void
 language plpgsql
 security definer
 set search_path to 'public'
as $function$
declare
  v_business_id uuid;
  v_status text;
  v_credited numeric;
  v_created timestamptz;
  v_item record;
begin
  select business_id, status, credited_amount, created_at into v_business_id, v_status, v_credited, v_created
  from orders where id = p_order_id;

  if v_business_id is null then
    raise exception 'Order not found';
  end if;

  if not has_permission(v_business_id, 'orders', 'delete') then
    raise exception 'Not authorized for this business';
  end if;

  if not is_business_owner(v_business_id)
     and member_flag(v_business_id, 'cancel_today_only')
     and (v_created at time zone 'Asia/Karachi')::date < (now() at time zone 'Asia/Karachi')::date then
    raise exception 'CANCEL_TODAY_ONLY: You can only cancel today''s orders. Ask the owner to cancel older ones.';
  end if;

  if v_status = 'cancelled' then
    raise exception 'This order is already cancelled';
  end if;

  if exists (select 1 from order_items where order_id = p_order_id and returned_quantity > 0) then
    raise exception 'Some items on this order were already returned. Process a return for the remaining items instead of cancelling.';
  end if;

  if v_credited > 0 then
    raise exception 'A return credit has been applied to this order. Process a return for the remaining items instead of cancelling.';
  end if;

  for v_item in select oi.product_id, oi.quantity from order_items oi where oi.order_id = p_order_id loop
    update products set stock_quantity = stock_quantity + v_item.quantity where id = v_item.product_id;

    insert into inventory_transactions (
      business_id, product_id, type, quantity, previous_quantity, new_quantity, reason, reference_type, reference_id, created_by
    )
    select v_business_id, v_item.product_id, 'return', v_item.quantity,
           p.stock_quantity - v_item.quantity, p.stock_quantity,
           p_reason, 'order', p_order_id, auth.uid()
    from products p where p.id = v_item.product_id;
  end loop;

  insert into refunds (business_id, order_id, customer_id, amount, payment_method, reason, refunded_by)
  select business_id, order_id, customer_id, sum(amount), payment_method, 'order_cancelled', auth.uid()
  from order_payments where order_id = p_order_id
  group by business_id, order_id, customer_id, payment_method
  having sum(amount) > 0;

  update orders set status = 'cancelled', updated_at = now() where id = p_order_id;
end;
$function$;

-- ===== Customer credit limit =====
alter table public.customers add column if not exists credit_limit numeric(12,2) check (credit_limit is null or credit_limit >= 0);

-- Checked when the sale commits, after any old balance it paid off is applied.
create or replace function public.check_customer_credit_limit()
 returns trigger
 language plpgsql
 security definer
 set search_path to 'public'
as $function$
declare
  v_limit numeric;
  v_due numeric;
begin
  if new.customer_id is null or new.status <> 'completed' then return null; end if;
  select credit_limit into v_limit from customers where id = new.customer_id;
  if v_limit is null then return null; end if;
  if is_business_owner(new.business_id) then return null; end if;
  select coalesce(sum(total - amount_paid - credited_amount), 0) into v_due
  from orders where customer_id = new.customer_id and status = 'completed' and total - amount_paid - credited_amount > 0;
  if v_due > v_limit then
    raise exception 'CREDIT_LIMIT: This sale takes the customer''s udhaar to Rs. %, above their limit of Rs. %. Take more payment, or ask the owner.', round(v_due, 2), v_limit;
  end if;
  return null;
end;
$function$;

drop trigger if exists trg_customer_credit_limit on public.orders;
create constraint trigger trg_customer_credit_limit
  after insert on public.orders
  deferrable initially deferred
  for each row execute function public.check_customer_credit_limit();

-- ===== Activity log: who did what =====
create table if not exists public.activity_log (
  id uuid primary key default gen_random_uuid(),
  business_id uuid not null references public.businesses(id) on delete cascade,
  user_id uuid references public.profiles(id) on delete set null,
  action text not null,
  details jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);
create index if not exists activity_log_business_idx on public.activity_log (business_id, created_at desc);
alter table public.activity_log enable row level security;

create or replace function public.log_activity(p_business_id uuid, p_action text, p_details jsonb)
 returns void
 language sql
 security definer
 set search_path to 'public'
as $function$
  insert into activity_log (business_id, user_id, action, details)
  values (p_business_id, (select id from profiles where id = auth.uid()), p_action, coalesce(p_details, '{}'::jsonb));
$function$;
revoke execute on function public.log_activity(uuid, text, jsonb) from public, anon, authenticated;

create or replace function public.trg_log_orders()
 returns trigger language plpgsql security definer set search_path to 'public'
as $function$
begin
  if tg_op = 'INSERT' and new.discount > 0 then
    perform log_activity(new.business_id, 'discount_given',
      jsonb_build_object('order', new.order_number, 'discount', new.discount, 'type', new.discount_type, 'value', new.discount_value, 'total', new.total));
  elsif tg_op = 'UPDATE' and new.status = 'cancelled' and old.status <> 'cancelled' then
    perform log_activity(new.business_id, 'order_cancelled', jsonb_build_object('order', new.order_number, 'total', new.total));
  end if;
  return null;
end;
$function$;
drop trigger if exists trg_activity_orders on public.orders;
create trigger trg_activity_orders after insert or update on public.orders for each row execute function public.trg_log_orders();

create or replace function public.trg_log_order_items()
 returns trigger language plpgsql security definer set search_path to 'public'
as $function$
declare v_p record; v_order record;
begin
  select name, selling_price, unit_type into v_p from products where id = new.product_id;
  if v_p.unit_type in ('each', 'weight') and abs(new.unit_price - v_p.selling_price) > 0.005 then
    select business_id, order_number into v_order from orders where id = new.order_id;
    perform log_activity(v_order.business_id, 'price_changed',
      jsonb_build_object('order', v_order.order_number, 'product', v_p.name, 'from', v_p.selling_price, 'to', new.unit_price));
  end if;
  return null;
end;
$function$;
drop trigger if exists trg_activity_order_items on public.order_items;
create trigger trg_activity_order_items after insert on public.order_items for each row execute function public.trg_log_order_items();

create or replace function public.trg_log_returns()
 returns trigger language plpgsql security definer set search_path to 'public'
as $function$
begin
  if new.no_receipt_amount > 0 and coalesce(old.no_receipt_amount, 0) = 0 then
    perform log_activity(new.business_id, 'return_no_receipt',
      jsonb_build_object('return', new.return_number, 'amount', new.no_receipt_amount, 'refund', new.net_amount));
  end if;
  return null;
end;
$function$;
drop trigger if exists trg_activity_returns on public.returns;
create trigger trg_activity_returns after update on public.returns for each row execute function public.trg_log_returns();

create or replace function public.trg_log_stock()
 returns trigger language plpgsql security definer set search_path to 'public'
as $function$
declare v_name text;
begin
  if new.type in ('adjustment', 'loss') then
    select name into v_name from products where id = new.product_id;
    perform log_activity(new.business_id, case when new.type = 'loss' then 'stock_loss' else 'stock_adjusted' end,
      jsonb_build_object('product', v_name, 'change', new.quantity, 'reason', new.reason, 'from', new.previous_quantity, 'to', new.new_quantity));
  end if;
  return null;
end;
$function$;
drop trigger if exists trg_activity_stock on public.inventory_transactions;
create trigger trg_activity_stock after insert on public.inventory_transactions for each row execute function public.trg_log_stock();

create or replace function public.trg_log_products()
 returns trigger language plpgsql security definer set search_path to 'public'
as $function$
begin
  if new.selling_price is distinct from old.selling_price then
    perform log_activity(new.business_id, 'price_updated',
      jsonb_build_object('product', new.name, 'from', old.selling_price, 'to', new.selling_price));
  end if;
  return null;
end;
$function$;
drop trigger if exists trg_activity_products on public.products;
create trigger trg_activity_products after update of selling_price on public.products for each row execute function public.trg_log_products();

create or replace function public.trg_log_customers()
 returns trigger language plpgsql security definer set search_path to 'public'
as $function$
begin
  perform log_activity(old.business_id, 'customer_deleted', jsonb_build_object('customer', old.name, 'phone', old.phone));
  return null;
end;
$function$;
drop trigger if exists trg_activity_customers on public.customers;
create trigger trg_activity_customers after delete on public.customers for each row execute function public.trg_log_customers();

create or replace function public.trg_log_members()
 returns trigger language plpgsql security definer set search_path to 'public'
as $function$
declare v_name text;
begin
  if new.permissions is distinct from old.permissions or new.role is distinct from old.role then
    select full_name into v_name from profiles where id = new.user_id;
    perform log_activity(new.business_id, 'permissions_changed', jsonb_build_object('member', v_name, 'role', new.role));
  end if;
  return null;
end;
$function$;
drop trigger if exists trg_activity_members on public.business_members;
create trigger trg_activity_members after update on public.business_members for each row execute function public.trg_log_members();

create or replace function public.get_activity(p_business_id uuid, p_limit integer default 200)
 returns table(id uuid, action text, details jsonb, created_at timestamptz, user_name text)
 language plpgsql
 stable security definer
 set search_path to 'public'
as $function$
begin
  if not (is_business_owner(p_business_id) or has_permission(p_business_id, 'team', 'view')) then
    raise exception 'You do not have permission to view activity';
  end if;
  return query
  select a.id, a.action, a.details, a.created_at, coalesce(p.full_name, 'Someone')
  from activity_log a left join profiles p on p.id = a.user_id
  where a.business_id = p_business_id
  order by a.created_at desc
  limit least(greatest(coalesce(p_limit, 200), 1), 500);
end;
$function$;

-- ===== Purchases: cancel, return to supplier, supplier balance =====
alter table public.purchases add column if not exists status text not null default 'completed';
alter table public.purchases add column if not exists cancelled_at timestamptz;

create table if not exists public.purchase_returns (
  id uuid primary key default gen_random_uuid(),
  business_id uuid not null references public.businesses(id) on delete cascade,
  supplier_id uuid not null references public.suppliers(id) on delete cascade,
  total numeric(12,2) not null default 0,
  notes text,
  created_at timestamptz not null default now(),
  created_by uuid references public.profiles(id) on delete set null
);
create table if not exists public.purchase_return_items (
  id uuid primary key default gen_random_uuid(),
  purchase_return_id uuid not null references public.purchase_returns(id) on delete cascade,
  product_id uuid not null references public.products(id) on delete cascade,
  quantity numeric(10,3) not null check (quantity > 0),
  unit_cost numeric(12,4) not null check (unit_cost >= 0),
  subtotal numeric(12,2) not null
);
alter table public.purchase_returns enable row level security;
alter table public.purchase_return_items enable row level security;
create policy purchase_returns_select on public.purchase_returns for select to authenticated
  using (has_permission(business_id, 'purchases', 'view'));
create policy purchase_return_items_select on public.purchase_return_items for select to authenticated
  using (exists (select 1 from purchase_returns r where r.id = purchase_return_id and has_permission(r.business_id, 'purchases', 'view')));
grant select on public.purchase_returns, public.purchase_return_items to authenticated;

-- Balance: bought - paid on the bill - paid later - returned. Negative means
-- the supplier owes the shop (returned more than was owed).
drop function if exists public.get_suppliers_with_balance(uuid);
create function public.get_suppliers_with_balance(p_business_id uuid)
 returns table(id uuid, name text, phone text, total_purchases numeric, total_paid numeric, total_returned numeric, balance numeric, last_purchase_at timestamptz)
 language plpgsql
 stable security definer
 set search_path to 'public'
as $function$
begin
  if not has_permission(p_business_id, 'purchases', 'view') then
    raise exception 'You do not have permission to view suppliers';
  end if;
  return query
  select s.id, s.name, s.phone,
    coalesce(pu.total, 0),
    coalesce(pu.paid, 0) + coalesce(sp.paid, 0),
    coalesce(pr.total, 0),
    coalesce(pu.total, 0) - coalesce(pu.paid, 0) - coalesce(sp.paid, 0) - coalesce(pr.total, 0),
    pu.last_at
  from suppliers s
  left join (select supplier_id, sum(total) as total, sum(amount_paid) as paid, max(created_at) as last_at
             from purchases where business_id = p_business_id and status <> 'cancelled' group by supplier_id) pu on pu.supplier_id = s.id
  left join (select supplier_id, sum(amount) as paid from supplier_payments where business_id = p_business_id group by supplier_id) sp
    on sp.supplier_id = s.id
  left join (select supplier_id, sum(total) as total from purchase_returns where business_id = p_business_id group by supplier_id) pr
    on pr.supplier_id = s.id
  where s.business_id = p_business_id
  order by s.name;
end;
$function$;

create or replace function public.record_supplier_payment(p_supplier_id uuid, p_amount numeric, p_payment_method text default 'cash', p_notes text default null)
 returns void
 language plpgsql
 security definer
 set search_path to 'public'
as $function$
declare
  v_business_id uuid;
  v_balance numeric;
begin
  select business_id into v_business_id from suppliers where id = p_supplier_id;
  if v_business_id is null then raise exception 'Supplier not found'; end if;
  if not has_permission(v_business_id, 'purchases', 'add') then
    raise exception 'You do not have permission to pay suppliers';
  end if;
  if p_amount is null or p_amount <= 0 then
    raise exception 'SUPPLIER_BAD_PAYMENT: Enter an amount more than 0.';
  end if;
  select balance into v_balance from get_suppliers_with_balance(v_business_id) where id = p_supplier_id;
  if round(p_amount, 2) > round(greatest(coalesce(v_balance, 0), 0), 2) then
    raise exception 'SUPPLIER_OVERPAID: You only owe this supplier Rs. %.', round(greatest(coalesce(v_balance, 0), 0), 2);
  end if;
  insert into supplier_payments (business_id, supplier_id, amount, payment_method, notes, created_by)
  values (v_business_id, p_supplier_id, round(p_amount, 2), coalesce(nullif(p_payment_method, ''), 'cash'), nullif(trim(p_notes), ''), auth.uid());
end;
$function$;

-- Undo a purchase entered by mistake: stock goes back out and the cost
-- returns to what it was before this delivery.
create or replace function public.cancel_purchase(p_purchase_id uuid)
 returns void
 language plpgsql
 security definer
 set search_path to 'public'
as $function$
declare
  v_p purchases%rowtype;
  v_item record;
  v_prod record;
  v_left numeric;
begin
  select * into v_p from purchases where id = p_purchase_id for update;
  if not found then raise exception 'Purchase not found'; end if;
  if not has_permission(v_p.business_id, 'purchases', 'add') then
    raise exception 'You do not have permission to cancel purchases';
  end if;
  if v_p.status = 'cancelled' then raise exception 'This purchase is already cancelled'; end if;
  -- Stock already sent back to this supplier may have come from this delivery;
  -- cancelling now would count it twice.
  if v_p.supplier_id is not null and exists (
    select 1 from purchase_returns where supplier_id = v_p.supplier_id and created_at > v_p.created_at
  ) then
    raise exception 'PURCHASE_CANT_CANCEL: Stock was returned to this supplier after this purchase, so it can''t be cancelled. Use Return stock for any other corrections.';
  end if;

  for v_item in select pi.product_id, pi.quantity, pi.subtotal from purchase_items pi where pi.purchase_id = p_purchase_id loop
    select name, stock_quantity, cost_price into v_prod from products where id = v_item.product_id for update;
    if v_prod.stock_quantity < v_item.quantity then
      raise exception 'PURCHASE_CANT_CANCEL: Part of % from this purchase is already sold (only % left), so it can''t be cancelled. Return the rest to the supplier instead.',
        v_prod.name, v_prod.stock_quantity;
    end if;
    v_left := v_prod.stock_quantity - v_item.quantity;
    update products set
      stock_quantity = v_left,
      cost_price = case when v_left > 0 then greatest(round((v_prod.stock_quantity * v_prod.cost_price - v_item.subtotal) / v_left, 4), 0)
                        else v_prod.cost_price end,
      updated_at = now()
    where id = v_item.product_id;
    insert into inventory_transactions (business_id, product_id, type, quantity, previous_quantity, new_quantity, reason, reference_type, reference_id, created_by)
    values (v_p.business_id, v_item.product_id, 'purchase_cancelled', -v_item.quantity, v_prod.stock_quantity, v_left,
            'Cancelled ' || v_p.purchase_number, 'purchase', p_purchase_id, auth.uid());
  end loop;

  update purchases set status = 'cancelled', cancelled_at = now() where id = p_purchase_id;
  perform log_activity(v_p.business_id, 'purchase_cancelled', jsonb_build_object('purchase', v_p.purchase_number, 'total', v_p.total));
end;
$function$;

-- Send stock back to a supplier (damaged, wrong item): stock goes out and
-- what you owe them goes down by its cost.
create or replace function public.create_purchase_return(p_business_id uuid, p_supplier_id uuid, p_items jsonb, p_notes text default null)
 returns jsonb
 language plpgsql
 security definer
 set search_path to 'public'
as $function$
declare
  v_return_id uuid;
  v_total numeric := 0;
  v_item jsonb;
  v_prod record;
  v_qty numeric;
  v_cost numeric;
begin
  if not has_permission(p_business_id, 'purchases', 'add') then
    raise exception 'You do not have permission to return stock to suppliers';
  end if;
  if not exists (select 1 from suppliers where id = p_supplier_id and business_id = p_business_id) then
    raise exception 'Invalid supplier';
  end if;
  if p_items is null or jsonb_typeof(p_items) <> 'array' or jsonb_array_length(p_items) = 0 then
    raise exception 'PURCHASE_EMPTY: Add at least one product to return.';
  end if;

  insert into purchase_returns (business_id, supplier_id, notes, created_by)
  values (p_business_id, p_supplier_id, nullif(trim(p_notes), ''), auth.uid()) returning id into v_return_id;

  for v_item in select * from jsonb_array_elements(p_items) loop
    v_qty := (v_item->>'quantity')::numeric;
    select name, stock_quantity, cost_price, unit_type into v_prod from products
    where id = (v_item->>'product_id')::uuid and business_id = p_business_id for update;
    if not found then raise exception 'Invalid product'; end if;
    v_cost := coalesce(nullif(v_item->>'unit_cost', '')::numeric, v_prod.cost_price);
    if v_qty is null or v_qty <= 0 then raise exception 'PURCHASE_BAD_QUANTITY: The quantity of % must be more than 0.', v_prod.name; end if;
    if v_prod.unit_type in ('each', 'pack') and v_qty <> trunc(v_qty) then
      raise exception 'PURCHASE_BAD_QUANTITY: % is counted in whole pieces.', v_prod.name;
    end if;
    if v_prod.stock_quantity < v_qty then
      raise exception 'PURCHASE_RETURN_STOCK: Only % of % is in stock.', v_prod.stock_quantity, v_prod.name;
    end if;
    if v_cost < 0 then raise exception 'PURCHASE_BAD_COST: Enter the cost of %.', v_prod.name; end if;

    insert into purchase_return_items (purchase_return_id, product_id, quantity, unit_cost, subtotal)
    values (v_return_id, (v_item->>'product_id')::uuid, v_qty, v_cost, round(v_qty * v_cost, 2));
    -- The rest of the stock keeps its value: take out what was returned at its own cost.
    update products set
      stock_quantity = stock_quantity - v_qty,
      cost_price = case when v_prod.stock_quantity - v_qty > 0
        then greatest(round((v_prod.stock_quantity * v_prod.cost_price - v_qty * v_cost) / (v_prod.stock_quantity - v_qty), 4), 0)
        else v_prod.cost_price end,
      updated_at = now()
    where id = (v_item->>'product_id')::uuid;
    insert into inventory_transactions (business_id, product_id, type, quantity, previous_quantity, new_quantity, reason, reference_type, reference_id, created_by, unit_cost)
    values (p_business_id, (v_item->>'product_id')::uuid, 'supplier_return', -v_qty, v_prod.stock_quantity, v_prod.stock_quantity - v_qty,
            'Returned to supplier', 'purchase_return', v_return_id, auth.uid(), v_cost);
    v_total := v_total + round(v_qty * v_cost, 2);
  end loop;

  update purchase_returns set total = v_total where id = v_return_id;
  perform log_activity(p_business_id, 'supplier_return', jsonb_build_object('total', v_total));
  return jsonb_build_object('purchase_return_id', v_return_id, 'total', v_total);
end;
$function$;

-- Suppliers can be renamed; deleting one is only allowed when nothing is owed
-- either way.
create policy suppliers_delete on public.suppliers for delete to authenticated
  using (has_permission(business_id, 'purchases', 'add'));
grant delete on public.suppliers to authenticated;

create or replace function public.prevent_delete_supplier_with_balance()
 returns trigger
 language plpgsql
 security definer
 set search_path to 'public'
as $function$
declare v_balance numeric;
begin
  select coalesce(sum(total - amount_paid), 0) into v_balance from purchases where supplier_id = old.id and status <> 'cancelled';
  v_balance := v_balance - coalesce((select sum(amount) from supplier_payments where supplier_id = old.id), 0)
                         - coalesce((select sum(total) from purchase_returns where supplier_id = old.id), 0);
  if abs(round(v_balance, 2)) > 0 then
    raise exception 'SUPPLIER_HAS_BALANCE: Settle the balance of Rs. % with this supplier before deleting them.', round(v_balance, 2);
  end if;
  return old;
end;
$function$;
drop trigger if exists trg_prevent_delete_supplier_with_balance on public.suppliers;
create trigger trg_prevent_delete_supplier_with_balance before delete on public.suppliers
  for each row execute function public.prevent_delete_supplier_with_balance();

-- Purchases in a period and what is owed to suppliers now, for Reports.
create or replace function public.get_purchase_report(p_business_id uuid, p_start_date date, p_end_date date)
 returns jsonb
 language plpgsql
 stable security definer
 set search_path to 'public'
as $function$
begin
  if not (has_permission(p_business_id, 'reports', 'view') or has_permission(p_business_id, 'purchases', 'view')) then
    raise exception 'You do not have permission to view reports';
  end if;
  return jsonb_build_object(
    'purchases', (select coalesce(sum(total), 0) from purchases where business_id = p_business_id and status <> 'cancelled'
                   and (created_at at time zone 'Asia/Karachi')::date between p_start_date and p_end_date),
    'supplier_payments', (select coalesce(sum(amount), 0) from supplier_payments where business_id = p_business_id
                   and (created_at at time zone 'Asia/Karachi')::date between p_start_date and p_end_date),
    'returned_to_suppliers', (select coalesce(sum(total), 0) from purchase_returns where business_id = p_business_id
                   and (created_at at time zone 'Asia/Karachi')::date between p_start_date and p_end_date),
    'owed_to_suppliers', case when has_permission(p_business_id, 'purchases', 'view')
      then (select coalesce(sum(greatest(balance, 0)), 0) from get_suppliers_with_balance(p_business_id)) else null end
  );
end;
$function$;

-- ===== Migration 20261203110000_receipts_recurring_bulk_prices =====
-- Receipt settings, monthly repeating expenses, raising prices in bulk, and a
-- pay-by date on supplier bills.

-- ===== Receipt settings per business =====
alter table public.businesses add column if not exists receipt_footer text;
alter table public.businesses add column if not exists receipt_show_logo boolean not null default true;
alter table public.businesses add column if not exists receipt_width integer not null default 80
  check (receipt_width in (58, 80));

-- ===== Expenses that repeat every month (rent, salary, bills) =====
alter table public.expenses add column if not exists repeat_monthly boolean not null default false;
alter table public.expenses add column if not exists recurring_parent_id uuid references public.expenses(id) on delete set null;

-- Adds this month's copy of every repeating expense whose day has come and
-- that hasn't been added yet. Safe to call as often as you like.
create or replace function public.create_due_recurring_expenses(p_business_id uuid)
 returns integer
 language plpgsql
 security definer
 set search_path to 'public'
as $function$
declare
  v_today date := (now() at time zone 'Asia/Karachi')::date;
  v_month_start date := date_trunc('month', v_today)::date;
  v_last_day integer := extract(day from (date_trunc('month', v_today) + interval '1 month - 1 day'))::integer;
  v_t record;
  v_due date;
  v_count integer := 0;
begin
  if not has_permission(p_business_id, 'expenses', 'add') then
    return 0;
  end if;
  for v_t in
    select * from expenses
    where business_id = p_business_id and repeat_monthly and recurring_parent_id is null
      and date < v_month_start
  loop
    v_due := v_month_start + (least(extract(day from v_t.date)::integer, v_last_day) - 1);
    continue when v_due > v_today;
    continue when exists (
      select 1 from expenses
      where recurring_parent_id = v_t.id and date >= v_month_start and date < (v_month_start + interval '1 month')::date
    );
    insert into expenses (business_id, title, category, amount, date, notes, recurring_parent_id)
    values (p_business_id, v_t.title, v_t.category, v_t.amount, v_due, v_t.notes, v_t.id);
    v_count := v_count + 1;
  end loop;
  return v_count;
end;
$function$;

-- ===== Raise (or lower) selling prices in one go =====
create or replace function public.bulk_update_prices(p_business_id uuid, p_category_id uuid, p_percent numeric, p_round_to numeric default 1)
 returns integer
 language plpgsql
 security definer
 set search_path to 'public'
as $function$
declare
  v_round numeric := greatest(coalesce(p_round_to, 1), 0.01);
  v_count integer;
begin
  if not has_permission(p_business_id, 'products', 'edit') then
    raise exception 'You do not have permission to change prices';
  end if;
  if p_percent is null or p_percent <= -100 or p_percent > 500 then
    raise exception 'BULK_PRICE_BAD: Enter a change between -99%% and 500%%.';
  end if;
  update products set
    selling_price = greatest(round(selling_price * (1 + p_percent / 100) / v_round) * v_round, 0),
    pack_price = case when pack_price is null then null
                      else greatest(round(pack_price * (1 + p_percent / 100) / v_round) * v_round, 0) end,
    updated_at = now()
  where business_id = p_business_id and is_active
    and (p_category_id is null or category_id = p_category_id);
  get diagnostics v_count = row_count;
  return v_count;
end;
$function$;

-- ===== Supplier bills: when they need to be paid =====
alter table public.purchases add column if not exists due_date date;

create or replace function public.set_purchase_due_date(p_purchase_id uuid, p_due_date date)
 returns void
 language plpgsql
 security definer
 set search_path to 'public'
as $function$
declare v_business_id uuid;
begin
  select business_id into v_business_id from purchases where id = p_purchase_id;
  if v_business_id is null then raise exception 'Purchase not found'; end if;
  if not has_permission(v_business_id, 'purchases', 'add') then
    raise exception 'You do not have permission to change purchases';
  end if;
  update purchases set due_date = p_due_date where id = p_purchase_id;
end;
$function$;

-- ===== Migration 20261130140000_hide_cost_price_columns (applied with APK 1.1.0) =====
-- Release together with the APK that reads cost prices through
-- get_product_costs: older app builds still select products.cost_price and
-- "*" directly, which this blocks.
-- The app reads products and order lines without their cost columns; cost
-- prices come only through get_product_costs for members allowed to see them.
revoke select on public.products from authenticated;
grant select (id, business_id, category_id, name, sku, selling_price, stock_quantity, low_stock_threshold,
  unit, description, is_active, created_at, updated_at, unit_type, pack_size, pack_price)
  on public.products to authenticated;

revoke select on public.order_items from authenticated;
grant select (id, order_id, product_id, quantity, unit_price, subtotal, returned_quantity)
  on public.order_items to authenticated;


-- ===== Migration 20261207100000_self_service_deletes =====
-- Owners can delete their own business, anyone can delete their own account,
-- and the admin delete-business works again.

-- The activity log wrote a row for every customer, product and member removed
-- while a whole business was being deleted, and that row pointed at the
-- business being deleted, so the delete failed. Nothing is logged for a
-- business that no longer exists.
create or replace function public.log_activity(p_business_id uuid, p_action text, p_details jsonb)
 returns void
 language sql
 security definer
 set search_path to 'public'
as $function$
  insert into activity_log (business_id, user_id, action, details)
  select p_business_id, (select id from profiles where id = auth.uid()), p_action, coalesce(p_details, '{}'::jsonb)
  where exists (select 1 from businesses where id = p_business_id);
$function$;

-- Deletes a business and everything in it. Internal: callers check who may.
create or replace function public.delete_business_everything(p_business_id uuid)
 returns void
 language plpgsql
 security definer
 set search_path to 'public'
as $function$
begin
  -- Rows that point at other rows of the same business without a cascade.
  delete from return_items ri using returns r where ri.return_id = r.id and r.business_id = p_business_id;
  delete from order_items oi using orders o where oi.order_id = o.id and o.business_id = p_business_id;
  -- Orders first, so the "customer still owes money" guard has nothing to block.
  delete from orders where business_id = p_business_id;
  delete from client_operations where business_id = p_business_id;
  delete from businesses where id = p_business_id;
end;
$function$;

-- Deletes a login. Their name is removed from records they made in any
-- business; the records stay. Internal: callers check who may.
create or replace function public.delete_user_everything(p_user_id uuid)
 returns void
 language plpgsql
 security definer
 set search_path to 'public', auth
as $function$
begin
  update orders set created_by = null where created_by = p_user_id;
  update orders set cancelled_by = null where cancelled_by = p_user_id;
  update order_payments set received_by = null where received_by = p_user_id;
  update refunds set refunded_by = null where refunded_by = p_user_id;
  update returns set created_by = null where created_by = p_user_id;
  update customer_payments set created_by = null where created_by = p_user_id;
  update inventory_transactions set created_by = null where created_by = p_user_id;
  update business_invitations set invited_by = null where invited_by = p_user_id;
  -- profiles, memberships and sessions go with the login (cascades).
  delete from auth.users where id = p_user_id;
end;
$function$;

revoke execute on function public.delete_business_everything(uuid) from public, anon, authenticated;
revoke execute on function public.delete_user_everything(uuid) from public, anon, authenticated;

-- Admin: same checks as before, now through the shared helpers.
create or replace function public.admin_delete_business(p_business_id uuid)
 returns void
 language plpgsql
 security definer
 set search_path to 'public'
as $function$
begin
  if not exists (select 1 from profiles where id = auth.uid() and is_platform_admin = true) then
    raise exception 'Not authorized';
  end if;
  if not exists (select 1 from businesses where id = p_business_id) then
    raise exception 'Business not found';
  end if;
  perform delete_business_everything(p_business_id);
end;
$function$;

create or replace function public.admin_delete_user(p_user_id uuid)
 returns void
 language plpgsql
 security definer
 set search_path to 'public', auth
as $function$
declare
  v_sole text;
begin
  if not exists (select 1 from profiles where id = auth.uid() and is_platform_admin = true) then
    raise exception 'Not authorized';
  end if;
  if p_user_id = auth.uid() then
    raise exception 'You cannot delete your own account here.';
  end if;
  if exists (select 1 from profiles where id = p_user_id and is_platform_admin = true) then
    raise exception 'Remove admin access before deleting this account.';
  end if;

  select string_agg(b.name, ', ') into v_sole
  from business_members bm join businesses b on b.id = bm.business_id
  where bm.user_id = p_user_id and bm.role = 'Owner'
    and not exists (
      select 1 from business_members o
      where o.business_id = bm.business_id and o.role = 'Owner' and o.user_id <> p_user_id
    );
  if v_sole is not null then
    raise exception 'SOLE_OWNER: This user is the only owner of: %. Delete those businesses first, or make someone else an owner.', v_sole;
  end if;

  perform delete_user_everything(p_user_id);
end;
$function$;

-- Owner: delete this business and all of its data.
create or replace function public.delete_my_business(p_business_id uuid)
 returns void
 language plpgsql
 security definer
 set search_path to 'public'
as $function$
begin
  if not exists (
    select 1 from business_members
    where business_id = p_business_id and user_id = auth.uid() and role = 'Owner'
  ) then
    raise exception 'Only the owner can delete this business.';
  end if;
  perform delete_business_everything(p_business_id);
end;
$function$;

-- Anyone: delete my own login. Businesses where I am the only owner are
-- deleted with it; in others I am just removed from the team.
create or replace function public.delete_my_account()
 returns void
 language plpgsql
 security definer
 set search_path to 'public', auth
as $function$
declare
  v_uid uuid := auth.uid();
  v_business uuid;
begin
  if v_uid is null then
    raise exception 'Not signed in';
  end if;
  if exists (select 1 from profiles where id = v_uid and is_platform_admin = true) then
    raise exception 'Admin accounts cannot be deleted from the app.';
  end if;

  for v_business in
    select bm.business_id from business_members bm
    where bm.user_id = v_uid and bm.role = 'Owner'
      and not exists (
        select 1 from business_members o
        where o.business_id = bm.business_id and o.role = 'Owner' and o.user_id <> v_uid
      )
  loop
    perform delete_business_everything(v_business);
  end loop;

  perform delete_user_everything(v_uid);
end;
$function$;

revoke execute on function public.delete_my_business(uuid) from public, anon;
revoke execute on function public.delete_my_account() from public, anon;
grant execute on function public.delete_my_business(uuid) to authenticated;
grant execute on function public.delete_my_account() to authenticated;


-- ===== Migration 20261207110000_finance_fixes =====

-- Money fixes from the finance check:
--  1. Returns refund what the customer actually paid (the bill discount is
--     taken off), and a deduction can't be negative or more than the return.
--  2. Returned goods can come back damaged: they don't go back on the shelf,
--     they count as a loss.
--  3. Stock counts: a shortfall can be a loss ("Count short"), extra stock
--     found spreads the same money over more pieces, an entry mistake only
--     fixes the number. Counting sets the real number on the server.
--  4. Cancelling a paid purchase asks whether the money came back; if not,
--     the supplier owes it (a credit on their khata).
--  5. Money back from a supplier can be recorded.
--  6. Sales made offline are always saved, even if another device sold the
--     last pieces meanwhile (stock may go below zero; online sales still stop).
--  7. Reports say how many sold products have no cost.
--  8. Purchases show what is really still due after supplier payments.
--  9. Old udhaar from the register (customers) and old dues (suppliers).
-- 10. A customer can pay in advance; the advance pays their next udhaar.
-- 11. Cash drawer (galla): opening cash, cash in and out, owner withdrawals,
--     and the counted cash at closing.

-- ---------------------------------------------------------------- columns

alter table public.orders add column if not exists kind text not null default 'sale';
alter table public.orders drop constraint if exists orders_kind_check;
alter table public.orders add constraint orders_kind_check check (kind in ('sale', 'opening_balance'));

alter table public.purchases add column if not exists kind text not null default 'purchase';
alter table public.purchases drop constraint if exists purchases_kind_check;
alter table public.purchases add constraint purchases_kind_check check (kind in ('purchase', 'opening_balance'));
-- For a cancelled purchase that was paid: did the supplier give the money back?
alter table public.purchases add column if not exists cancel_refunded boolean;

-- A supplier "payment" that is really a credit (money left with them after a
-- cancelled purchase), not cash paid out.
alter table public.supplier_payments add column if not exists is_credit boolean not null default false;

-- How much of an advance has already paid for later udhaar.
alter table public.customer_payments add column if not exists applied numeric not null default 0;

alter table public.return_items add column if not exists damaged boolean not null default false;

-- How an expense was paid, so the cash drawer only counts cash.
alter table public.expenses add column if not exists payment_method text not null default 'cash';
alter table public.expenses drop constraint if exists expenses_payment_method_check;
alter table public.expenses add constraint expenses_payment_method_check check (payment_method in ('cash', 'card', 'bank', 'online', 'other'));

-- Offline sales must always save; online sales check stock themselves.
alter table public.products drop constraint if exists products_stock_quantity_check;

-- ---------------------------------------------------------------- tables

create table if not exists public.supplier_refunds (
  id uuid primary key default gen_random_uuid(),
  business_id uuid not null references public.businesses(id) on delete cascade,
  supplier_id uuid not null references public.suppliers(id) on delete cascade,
  amount numeric not null check (amount > 0),
  payment_method text not null default 'cash' check (payment_method in ('cash', 'card', 'bank', 'online', 'other')),
  notes text,
  created_at timestamptz not null default now(),
  created_by uuid references auth.users(id) on delete set null
);
alter table public.supplier_refunds enable row level security;
drop policy if exists supplier_refunds_select on public.supplier_refunds;
create policy supplier_refunds_select on public.supplier_refunds
  for select using (has_permission(business_id, 'purchases', 'view'));
create index if not exists supplier_refunds_supplier_idx on public.supplier_refunds (supplier_id);

create table if not exists public.customer_advance_uses (
  id uuid primary key default gen_random_uuid(),
  payment_id uuid not null references public.customer_payments(id) on delete cascade,
  order_id uuid not null references public.orders(id) on delete cascade,
  amount numeric not null check (amount > 0),
  created_at timestamptz not null default now()
);
alter table public.customer_advance_uses enable row level security;
create index if not exists customer_advance_uses_order_idx on public.customer_advance_uses (order_id);

create table if not exists public.cash_entries (
  id uuid primary key default gen_random_uuid(),
  business_id uuid not null references public.businesses(id) on delete cascade,
  kind text not null check (kind in ('opening', 'count', 'withdrawal', 'deposit')),
  amount numeric not null check (amount >= 0),
  entry_date date not null default ((now() at time zone 'Asia/Karachi')::date),
  note text,
  created_at timestamptz not null default now(),
  created_by uuid references auth.users(id) on delete set null
);
alter table public.cash_entries enable row level security;
drop policy if exists cash_entries_select on public.cash_entries;
create policy cash_entries_select on public.cash_entries
  for select using (has_permission(business_id, 'reports', 'view'));
create index if not exists cash_entries_business_date_idx on public.cash_entries (business_id, entry_date);

-- Written only through the functions below.
revoke insert, update, delete on public.supplier_refunds, public.customer_advance_uses, public.cash_entries from anon, authenticated;

-- ---------------------------------------------------------------- advances

-- Pays a customer's order from advance they gave earlier. Internal.
create or replace function public.apply_customer_advance(p_order_id uuid)
 returns void
 language plpgsql
 security definer
 set search_path to 'public'
as $function$
declare
  v_order record;
  v_due numeric;
  v_payment record;
  v_apply numeric;
begin
  select id, customer_id, total - amount_paid - credited_amount as due into v_order
  from orders where id = p_order_id and status = 'completed';
  if v_order.id is null or v_order.customer_id is null then return; end if;
  v_due := round(v_order.due, 2);
  for v_payment in
    select id, amount - applied as left_amount from customer_payments
    where customer_id = v_order.customer_id and amount - applied > 0
    order by created_at
    for update
  loop
    exit when v_due <= 0;
    v_apply := least(v_due, v_payment.left_amount);
    update customer_payments set applied = applied + v_apply where id = v_payment.id;
    insert into customer_advance_uses (payment_id, order_id, amount) values (v_payment.id, p_order_id, v_apply);
    update orders set amount_paid = amount_paid + v_apply, updated_at = now() where id = p_order_id;
    v_due := v_due - v_apply;
  end loop;
end;
$function$;
revoke execute on function public.apply_customer_advance(uuid) from public, anon, authenticated;

-- ---------------------------------------------------------------- sales

drop function if exists public.create_order(uuid, uuid, text, numeric, text, jsonb, numeric, text, text);
create function public.create_order(
  p_business_id uuid, p_customer_id uuid, p_discount_type text, p_discount_value numeric, p_notes text,
  p_items jsonb, p_amount_paid numeric default null, p_payment_method text default 'cash',
  p_client_ref text default null, p_allow_negative_stock boolean default false)
 returns uuid
 language plpgsql
 security definer
 set search_path to 'public'
as $function$
declare
  v_business_id uuid := p_business_id;
  v_order_id uuid;
  v_order_number text;
  v_next_seq integer;
  v_subtotal numeric := 0;
  v_discount numeric := 0;
  v_discount_value numeric := coalesce(p_discount_value, 0);
  v_discount_type text := coalesce(p_discount_type, 'flat');
  v_total numeric;
  v_amount_paid numeric;
  v_order_paid numeric;
  v_extra numeric := 0;
  v_apply numeric;
  v_old record;
  v_item jsonb;
  v_product record;
  v_qty numeric;
  v_unit_price numeric;
  v_standard_price numeric;
  v_packs numeric;
  v_line_subtotal numeric;
  v_existing jsonb;
  v_is_owner boolean;
  v_sales jsonb;
  v_limit numeric;
begin
  if not exists (select 1 from business_members where business_id = v_business_id and user_id = auth.uid()) then
    raise exception 'You are not a member of this business';
  end if;

  if not has_permission(v_business_id, 'orders', 'add') then
    raise exception 'You do not have permission to create orders';
  end if;

  if p_client_ref is not null then
    select result into v_existing from client_operations where business_id = v_business_id and client_ref = p_client_ref;
    if v_existing is not null then
      return (v_existing->>'order_id')::uuid;
    end if;
  end if;

  v_is_owner := is_business_owner(v_business_id);
  select coalesce(permissions->'sales', '{}'::jsonb) into v_sales
  from business_members where business_id = v_business_id and user_id = auth.uid();

  if p_customer_id is not null and not exists (select 1 from customers where id = p_customer_id and business_id = v_business_id) then
    raise exception 'Invalid customer';
  end if;

  if p_items is null or jsonb_typeof(p_items) <> 'array' or jsonb_array_length(p_items) = 0 then
    raise exception 'SALE_EMPTY: Add at least one product to the order.';
  end if;

  for v_item in select * from jsonb_array_elements(p_items) loop
    select name, selling_price, unit_type, pack_size, pack_price into v_product
    from products where id = (v_item->>'product_id')::uuid and business_id = v_business_id;
    if not found then
      raise exception 'Invalid product in order';
    end if;

    v_qty := (v_item->>'quantity')::numeric;
    if v_qty is null or v_qty <= 0 then
      raise exception 'SALE_BAD_QUANTITY: The quantity of % must be more than 0.', v_product.name;
    end if;
    if v_product.unit_type in ('each', 'pack') and v_qty <> trunc(v_qty) then
      raise exception 'SALE_BAD_QUANTITY: % is sold in whole pieces, so its quantity can''t be %.', v_product.name, v_qty;
    end if;

    if v_product.unit_type = 'pack' and coalesce(v_product.pack_size, 0) > 0 and v_product.pack_price is not null then
      v_packs := floor(v_qty / v_product.pack_size + 1e-9);
      v_standard_price := (v_packs * v_product.pack_price + (v_qty - v_packs * v_product.pack_size) * v_product.selling_price) / v_qty;
    else
      v_standard_price := v_product.selling_price;
    end if;

    v_unit_price := coalesce((v_item->>'unit_price_override')::numeric, v_product.selling_price);
    if abs(round(v_unit_price * v_qty, 2) - round(v_standard_price * v_qty, 2)) > 0.01 then
      if not v_is_owner and (v_sales->>'price')::boolean is not true then
        raise exception 'SALE_PRICE_NOT_ALLOWED: You are not allowed to change the price of %.', v_product.name;
      end if;
      if v_unit_price <= 0 then
        raise exception 'SALE_BAD_PRICE: The price of % must be more than 0.', v_product.name;
      end if;
    end if;

    v_subtotal := v_subtotal + round(v_unit_price * v_qty, 2);
  end loop;

  if v_discount_type not in ('flat', 'percentage') then
    raise exception 'Invalid discount type';
  end if;
  if v_discount_value < 0 then
    raise exception 'SALE_BAD_DISCOUNT: A discount can''t be less than 0.';
  end if;
  if v_discount_value > 0 then
    if v_discount_type = 'percentage' then
      if v_discount_value > 100 then
        raise exception 'SALE_BAD_DISCOUNT: A discount can''t be more than 100%%.';
      end if;
      if not v_is_owner then
        if (v_sales->>'discount_percent')::boolean is not true then
          raise exception 'SALE_DISCOUNT_NOT_ALLOWED: You are not allowed to give a percentage discount.';
        end if;
        v_limit := nullif(v_sales->>'discount_percent_max', '')::numeric;
        if v_limit is not null and v_discount_value > v_limit then
          raise exception 'SALE_DISCOUNT_OVER_LIMIT: You can give at most % percent discount.', v_limit;
        end if;
      end if;
      v_discount := round(v_subtotal * (v_discount_value / 100), 2);
    else
      if v_discount_value > v_subtotal then
        raise exception 'SALE_BAD_DISCOUNT: The discount can''t be more than the order subtotal.';
      end if;
      if not v_is_owner then
        if (v_sales->>'discount_flat')::boolean is not true then
          raise exception 'SALE_DISCOUNT_NOT_ALLOWED: You are not allowed to give a discount in rupees.';
        end if;
        v_limit := nullif(v_sales->>'discount_flat_max', '')::numeric;
        if v_limit is not null and v_discount_value > v_limit then
          raise exception 'SALE_DISCOUNT_OVER_LIMIT: You can give at most Rs. % discount.', v_limit;
        end if;
      end if;
      v_discount := round(v_discount_value, 2);
    end if;
  end if;

  v_total := greatest(v_subtotal - v_discount, 0);
  v_amount_paid := round(coalesce(p_amount_paid, v_total), 2);

  if v_amount_paid < 0 then
    raise exception 'SALE_BAD_PAYMENT: The amount paid can''t be less than 0.';
  end if;

  if p_customer_id is null then
    if v_amount_paid < v_total then
      raise exception 'Walk-in orders must be paid in full';
    end if;
    if v_amount_paid > v_total then
      raise exception 'SALE_OVERPAID: The amount paid is more than the order total. Enter the change separately.';
    end if;
  end if;
  -- A customer paying more than this bill: first their old udhaar, and
  -- anything left is kept as advance for next time.

  v_order_paid := least(v_amount_paid, v_total);
  v_extra := v_amount_paid - v_order_paid;

  update businesses set next_order_number = next_order_number + 1
  where id = v_business_id
  returning next_order_number - 1 into v_next_seq;
  v_order_number := 'ORD-' || lpad(v_next_seq::text, 4, '0');

  insert into orders (business_id, customer_id, order_number, status, subtotal, discount_type, discount_value, discount, total, notes, amount_paid, payment_method)
  values (v_business_id, p_customer_id, v_order_number, 'completed', v_subtotal, v_discount_type, v_discount_value, v_discount, v_total, p_notes, v_order_paid, coalesce(p_payment_method, 'cash'))
  returning id into v_order_id;

  if v_order_paid > 0 then
    insert into order_payments (business_id, order_id, customer_id, amount, payment_method, received_by)
    values (v_business_id, v_order_id, p_customer_id, v_order_paid, coalesce(p_payment_method, 'cash'), auth.uid());
  end if;

  if v_extra > 0 then
    for v_old in
      select id, total - amount_paid - credited_amount as due
      from orders
      where customer_id = p_customer_id and status = 'completed' and id <> v_order_id
        and total - amount_paid - credited_amount > 0
      order by created_at asc
    loop
      exit when v_extra <= 0;
      v_apply := least(v_extra, v_old.due);
      update orders set amount_paid = amount_paid + v_apply, updated_at = now() where id = v_old.id;
      insert into order_payments (business_id, order_id, customer_id, amount, payment_method, received_by)
      values (v_business_id, v_old.id, p_customer_id, v_apply, coalesce(p_payment_method, 'cash'), auth.uid());
      v_extra := v_extra - v_apply;
    end loop;
    if v_extra > 0 then
      insert into customer_payments (business_id, customer_id, amount, payment_method, notes, created_by)
      values (v_business_id, p_customer_id, round(v_extra, 2), coalesce(p_payment_method, 'cash'), 'Advance', auth.uid());
    end if;
  end if;

  for v_item in select * from jsonb_array_elements(p_items) loop
    select name, selling_price, cost_price, stock_quantity into v_product from products where id = (v_item->>'product_id')::uuid for update;
    v_qty := (v_item->>'quantity')::numeric;
    if not p_allow_negative_stock and v_product.stock_quantity < v_qty then
      raise exception 'SALE_NO_STOCK: Only % of % is in stock.', round(greatest(v_product.stock_quantity, 0), 3), v_product.name;
    end if;
    v_unit_price := coalesce((v_item->>'unit_price_override')::numeric, v_product.selling_price);
    v_line_subtotal := round(v_unit_price * v_qty, 2);

    insert into order_items (order_id, product_id, quantity, unit_price, unit_cost, subtotal)
    values (v_order_id, (v_item->>'product_id')::uuid, v_qty, v_unit_price, v_product.cost_price, v_line_subtotal);

    update products set stock_quantity = stock_quantity - v_qty where id = (v_item->>'product_id')::uuid;

    insert into inventory_transactions (business_id, product_id, type, quantity, previous_quantity, new_quantity, reason, reference_type, reference_id, created_by)
    values (v_business_id, (v_item->>'product_id')::uuid, 'sale', -v_qty,
            v_product.stock_quantity, v_product.stock_quantity - v_qty, 'Order sale', 'order', v_order_id, auth.uid());
  end loop;

  if p_customer_id is not null and v_order_paid < v_total then
    perform apply_customer_advance(v_order_id);
  end if;

  if p_client_ref is not null then
    insert into client_operations (business_id, client_ref, kind, result)
    values (v_business_id, p_client_ref, 'order', jsonb_build_object('order_id', v_order_id));
  end if;

  return v_order_id;
end;
$function$;
revoke execute on function public.create_order(uuid, uuid, text, numeric, text, jsonb, numeric, text, text, boolean) from public, anon;
grant execute on function public.create_order(uuid, uuid, text, numeric, text, jsonb, numeric, text, text, boolean) to authenticated;

-- Money from a customer: their udhaar first (oldest first), the rest is advance.
create or replace function public.record_customer_payment(p_customer_id uuid, p_amount numeric, p_payment_method text default 'cash', p_client_ref text default null)
 returns void
 language plpgsql
 security definer
 set search_path to 'public'
as $function$
declare
  v_business_id uuid;
  v_remaining numeric := round(p_amount, 2);
  v_order record;
  v_apply numeric;
begin
  select business_id into v_business_id from customers where id = p_customer_id;
  if v_business_id is null then raise exception 'Customer not found'; end if;
  if not (has_permission(v_business_id, 'orders', 'edit')
          or (member_flag(v_business_id, 'receive_payments') and business_subscription_active(v_business_id))) then
    raise exception 'You do not have permission to record payments';
  end if;
  if p_client_ref is not null and exists (
    select 1 from client_operations where business_id = v_business_id and client_ref = p_client_ref
  ) then
    return;
  end if;
  if p_amount is null or p_amount <= 0 then raise exception 'Payment amount must be greater than 0'; end if;

  for v_order in
    select id, total - amount_paid - credited_amount as due
    from orders
    where customer_id = p_customer_id and status = 'completed' and total - amount_paid - credited_amount > 0
    order by created_at asc
  loop
    exit when v_remaining <= 0;
    v_apply := least(v_remaining, v_order.due);
    update orders set amount_paid = amount_paid + v_apply, updated_at = now() where id = v_order.id;
    insert into order_payments (business_id, order_id, customer_id, amount, payment_method, received_by)
    values (v_business_id, v_order.id, p_customer_id, v_apply, coalesce(p_payment_method, 'cash'), auth.uid());
    v_remaining := v_remaining - v_apply;
  end loop;

  if v_remaining > 0 then
    insert into customer_payments (business_id, customer_id, amount, payment_method, notes, created_by)
    values (v_business_id, p_customer_id, v_remaining, coalesce(p_payment_method, 'cash'), 'Advance', auth.uid());
  end if;

  if p_client_ref is not null then
    insert into client_operations (business_id, client_ref, kind, result)
    values (v_business_id, p_client_ref, 'customer_payment', jsonb_build_object('amount', round(p_amount, 2)));
  end if;
end;
$function$;

create or replace function public.app_cancel_order(p_order_id uuid, p_reason text default 'Order cancelled')
 returns void
 language plpgsql
 security definer
 set search_path to 'public'
as $function$
declare
  v_business_id uuid;
  v_status text;
  v_credited numeric;
  v_created timestamptz;
  v_item record;
begin
  select business_id, status, credited_amount, created_at into v_business_id, v_status, v_credited, v_created
  from orders where id = p_order_id;
  if v_business_id is null then raise exception 'Order not found'; end if;
  if not has_permission(v_business_id, 'orders', 'delete') then raise exception 'Not authorized for this business'; end if;
  if not is_business_owner(v_business_id) and member_flag(v_business_id, 'cancel_today_only')
     and (v_created at time zone 'Asia/Karachi')::date < (now() at time zone 'Asia/Karachi')::date then
    raise exception 'CANCEL_TODAY_ONLY: You can only cancel today''s orders. Ask the owner to cancel older ones.';
  end if;
  if v_status = 'cancelled' then raise exception 'This order is already cancelled'; end if;
  if exists (select 1 from order_items where order_id = p_order_id and returned_quantity > 0) then
    raise exception 'Some items on this order were already returned. Process a return for the remaining items instead of cancelling.';
  end if;
  if v_credited > 0 then
    raise exception 'A return credit has been applied to this order. Process a return for the remaining items instead of cancelling.';
  end if;

  for v_item in select oi.product_id, oi.quantity from order_items oi where oi.order_id = p_order_id loop
    update products set stock_quantity = stock_quantity + v_item.quantity where id = v_item.product_id;
    insert into inventory_transactions (business_id, product_id, type, quantity, previous_quantity, new_quantity, reason, reference_type, reference_id, created_by)
    select v_business_id, v_item.product_id, 'return', v_item.quantity, p.stock_quantity - v_item.quantity, p.stock_quantity, p_reason, 'order', p_order_id, auth.uid()
    from products p where p.id = v_item.product_id;
  end loop;

  -- Advance that paid this order goes back to being advance.
  update customer_payments cp set applied = cp.applied - u.amount
  from (select payment_id, sum(amount) as amount from customer_advance_uses where order_id = p_order_id group by payment_id) u
  where cp.id = u.payment_id;
  delete from customer_advance_uses where order_id = p_order_id;

  insert into refunds (business_id, order_id, customer_id, amount, payment_method, reason, refunded_by)
  select business_id, order_id, customer_id, sum(amount), payment_method, 'order_cancelled', auth.uid()
  from order_payments where order_id = p_order_id
  group by business_id, order_id, customer_id, payment_method
  having sum(amount) > 0;

  update orders set status = 'cancelled', updated_at = now() where id = p_order_id;
end;
$function$;

-- Old udhaar from before the app, as one entry on the customer's khata.
create or replace function public.add_customer_opening_balance(p_customer_id uuid, p_amount numeric, p_note text default null)
 returns uuid
 language plpgsql
 security definer
 set search_path to 'public'
as $function$
declare
  v_business_id uuid;
  v_order_id uuid;
  v_n integer;
begin
  select business_id into v_business_id from customers where id = p_customer_id;
  if v_business_id is null then raise exception 'Customer not found'; end if;
  if not (is_business_owner(v_business_id) or has_permission(v_business_id, 'customers', 'edit')) then
    raise exception 'You do not have permission to change this customer''s khata';
  end if;
  if p_amount is null or p_amount <= 0 then raise exception 'OPENING_BAD_AMOUNT: Enter an amount more than 0.'; end if;

  select count(*) + 1 into v_n from orders where business_id = v_business_id and kind = 'opening_balance';
  insert into orders (business_id, customer_id, order_number, status, kind, subtotal, total, amount_paid, payment_method, notes)
  values (v_business_id, p_customer_id, 'OB-' || lpad(v_n::text, 3, '0') || '-' || substr(gen_random_uuid()::text, 1, 4),
          'completed', 'opening_balance', round(p_amount, 2), round(p_amount, 2), 0, 'cash',
          coalesce(nullif(trim(p_note), ''), 'Old udhaar'))
  returning id into v_order_id;
  perform apply_customer_advance(v_order_id);
  return v_order_id;
end;
$function$;
revoke execute on function public.add_customer_opening_balance(uuid, numeric, text) from public, anon;
grant execute on function public.add_customer_opening_balance(uuid, numeric, text) to authenticated;

drop function if exists public.get_customers_with_balance(uuid);
create function public.get_customers_with_balance(p_business_id uuid)
 returns table(id uuid, name text, phone text, total_purchases numeric, total_paid numeric, total_due numeric, advance numeric)
 language plpgsql
 security definer
 set search_path to 'public'
as $function$
declare
  v_business_id uuid := p_business_id;
begin
  if not has_permission(v_business_id, 'customers', 'view') then
    raise exception 'You do not have permission to view customers';
  end if;
  return query
  select c.id, c.name, c.phone,
    coalesce(o.sales_total, 0) as total_purchases,
    coalesce(o.paid, 0) + coalesce(p.unapplied, 0) as total_paid,
    greatest(coalesce(o.due, 0) - coalesce(p.unapplied, 0), 0) as total_due,
    greatest(coalesce(p.unapplied, 0) - coalesce(o.due, 0), 0) as advance
  from customers c
  left join (
    select customer_id,
      sum(total) filter (where kind = 'sale') as sales_total,
      sum(amount_paid) as paid,
      sum(greatest(total - amount_paid - credited_amount, 0)) as due
    from orders
    where business_id = v_business_id and status = 'completed'
    group by customer_id
  ) o on o.customer_id = c.id
  left join (
    select customer_id, sum(amount - applied) as unapplied
    from customer_payments
    where business_id = v_business_id
    group by customer_id
  ) p on p.customer_id = c.id
  where c.business_id = v_business_id
  order by c.name;
end;
$function$;
revoke execute on function public.get_customers_with_balance(uuid) from public, anon;
grant execute on function public.get_customers_with_balance(uuid) to authenticated;

-- ---------------------------------------------------------------- returns

create or replace function public.create_return(
  p_business_id uuid, p_customer_id uuid, p_items jsonb, p_deduction_type text, p_deduction_value numeric,
  p_notes text, p_dry_run boolean default false, p_refund_method text default 'cash', p_client_ref text default null)
 returns jsonb
 language plpgsql
 security definer
 set search_path to 'public'
as $function$
declare
  v_business_id uuid := p_business_id;
  v_return_id uuid;
  v_return_number text;
  v_next_seq integer;
  v_gross numeric := 0;
  v_deduction numeric := 0;
  v_deduction_type text := coalesce(nullif(p_deduction_type, ''), 'flat');
  v_deduction_value numeric := coalesce(p_deduction_value, 0);
  v_net numeric;
  v_item jsonb;
  v_product_id uuid;
  v_product_name text;
  v_quantity numeric;
  v_damaged boolean;
  v_matched_order_item_id uuid;
  v_unit_price numeric;
  v_unit_cost numeric;
  v_order_subtotal numeric;
  v_order_total numeric;
  v_current_stock numeric;
  v_line_items jsonb := '[]'::jsonb;
  v_line_subtotal numeric;
  v_unit_type text;
  v_pack_size numeric;
  v_pack_price numeric;
  v_packs numeric;
  v_loose numeric;
  v_refund_method text := coalesce(nullif(p_refund_method, ''), 'cash');
  v_customer_due numeric := 0;
  v_credit numeric := 0;
  v_cash_refund numeric := 0;
  v_remaining numeric;
  v_apply numeric;
  v_ord record;
  v_existing jsonb;
  v_result jsonb;
  v_is_owner boolean;
  v_sales jsonb;
  v_no_receipt numeric := 0;
  v_no_receipt_pct numeric := 100;
  v_no_receipt_max numeric;
begin
  if not has_permission(v_business_id, 'returns', 'add') then
    raise exception 'You do not have permission to process returns';
  end if;

  if p_client_ref is not null and not p_dry_run then
    select result into v_existing from client_operations where business_id = v_business_id and client_ref = p_client_ref;
    if v_existing is not null then return v_existing; end if;
  end if;

  if v_deduction_type not in ('flat', 'percentage') then
    raise exception 'RETURN_BAD_DEDUCTION: Unknown deduction type.';
  end if;
  if v_deduction_value < 0 then
    raise exception 'RETURN_BAD_DEDUCTION: The deduction can''t be less than 0.';
  end if;
  if v_deduction_type = 'percentage' and v_deduction_value > 100 then
    raise exception 'RETURN_BAD_DEDUCTION: The deduction can''t be more than 100%%.';
  end if;

  v_is_owner := is_business_owner(v_business_id);
  select coalesce(permissions->'sales', '{}'::jsonb) into v_sales
  from business_members where business_id = v_business_id and user_id = auth.uid();
  if not v_is_owner then
    v_no_receipt_pct := least(greatest(coalesce(nullif(v_sales->>'return_no_receipt_percent', '')::numeric, 100), 0), 100);
    v_no_receipt_max := nullif(v_sales->>'return_no_receipt_max', '')::numeric;
  end if;

  if p_items is null or jsonb_typeof(p_items) <> 'array' or jsonb_array_length(p_items) = 0 then
    raise exception 'RETURN_EMPTY: Add at least one product being returned.';
  end if;
  if v_refund_method not in ('cash', 'card', 'bank', 'online', 'other') then
    raise exception 'Invalid refund method';
  end if;
  if p_customer_id is not null and not exists (select 1 from customers where id = p_customer_id and business_id = v_business_id) then
    raise exception 'Invalid customer';
  end if;

  if not p_dry_run then
    update businesses set next_return_number = next_return_number + 1
    where id = v_business_id returning next_return_number - 1 into v_next_seq;
    v_return_number := 'RET-' || lpad(v_next_seq::text, 4, '0');
    insert into returns (business_id, customer_id, return_number, notes, created_by)
    values (v_business_id, p_customer_id, v_return_number, p_notes, auth.uid())
    returning id into v_return_id;
  end if;

  for v_item in select * from jsonb_array_elements(p_items) loop
    v_product_id := (v_item->>'product_id')::uuid;
    v_quantity := (v_item->>'quantity')::numeric;
    v_damaged := coalesce((v_item->>'damaged')::boolean, false);
    select name into v_product_name from products where id = v_product_id and business_id = v_business_id;
    if v_product_name is null then raise exception 'Invalid product in return'; end if;
    if v_quantity is null or v_quantity <= 0 then
      raise exception 'RETURN_BAD_QUANTITY: The quantity of % must be more than 0.', v_product_name;
    end if;

    v_matched_order_item_id := null;
    select oi.id, oi.unit_price, oi.unit_cost, o.subtotal, o.total
      into v_matched_order_item_id, v_unit_price, v_unit_cost, v_order_subtotal, v_order_total
    from order_items oi
    join orders o on o.id = oi.order_id
    left join (
      select reference_id, sum(quantity) as returned_qty
      from inventory_transactions
      where type = 'customer_return' and reference_type = 'order_item'
      group by reference_id
    ) ret on ret.reference_id = oi.id
    where oi.product_id = v_product_id and o.business_id = v_business_id and o.status != 'cancelled'
      and (oi.quantity - coalesce(ret.returned_qty, 0)) >= v_quantity
    order by case when p_customer_id is not null and o.customer_id = p_customer_id then 0 else 1 end, o.created_at desc
    limit 1;

    if v_matched_order_item_id is null then
      select unit_type, pack_size, pack_price, selling_price, cost_price
        into v_unit_type, v_pack_size, v_pack_price, v_unit_price, v_unit_cost
      from products where id = v_product_id;
      if v_unit_type = 'pack' and v_pack_size is not null and v_pack_size > 0 then
        v_packs := floor(v_quantity / v_pack_size + 1e-9);
        v_loose := v_quantity - v_packs * v_pack_size;
        v_line_subtotal := round(v_packs * coalesce(v_pack_price, 0) + v_loose * v_unit_price, 2);
        v_unit_price := case when v_quantity > 0 then round(v_line_subtotal / v_quantity, 6) else v_unit_price end;
      else
        v_line_subtotal := round(v_unit_price * v_quantity, 2);
      end if;
      if not v_is_owner and (v_sales->>'return_no_receipt')::boolean is not true then
        raise exception 'RETURN_NO_RECEIPT_NOT_ALLOWED: % was not found in any earlier sale, and you are not allowed to take returns without a receipt.', v_product_name;
      end if;
      if v_no_receipt_pct < 100 then
        v_line_subtotal := round(v_line_subtotal * v_no_receipt_pct / 100, 2);
        v_unit_price := case when v_quantity > 0 then round(v_line_subtotal / v_quantity, 6) else v_unit_price end;
      end if;
      v_no_receipt := v_no_receipt + v_line_subtotal;
    else
      -- What the customer actually paid per piece: the bill discount is
      -- spread over its items.
      if coalesce(v_order_subtotal, 0) > 0 and v_order_total < v_order_subtotal then
        v_unit_price := round(v_unit_price * v_order_total / v_order_subtotal, 6);
      end if;
      v_line_subtotal := round(v_unit_price * v_quantity, 2);
    end if;

    v_gross := v_gross + v_line_subtotal;
    v_line_items := v_line_items || jsonb_build_object(
      'product_id', v_product_id, 'product_name', v_product_name, 'quantity', v_quantity,
      'unit_price', v_unit_price, 'subtotal', v_line_subtotal,
      'matched_sale', v_matched_order_item_id is not null, 'damaged', v_damaged);

    if not p_dry_run then
      insert into return_items (return_id, product_id, order_item_id, quantity, unit_price, unit_cost, subtotal, damaged)
      values (v_return_id, v_product_id, v_matched_order_item_id, v_quantity, v_unit_price, v_unit_cost, v_line_subtotal, v_damaged);
      if v_matched_order_item_id is not null then
        update order_items set returned_quantity = returned_quantity + v_quantity where id = v_matched_order_item_id;
      end if;
      select stock_quantity into v_current_stock from products where id = v_product_id for update;
      update products set stock_quantity = stock_quantity + v_quantity where id = v_product_id;
      insert into inventory_transactions (business_id, product_id, type, quantity, previous_quantity, new_quantity, reason, reference_type, reference_id, created_by)
      values (v_business_id, v_product_id, 'customer_return', v_quantity, v_current_stock, v_current_stock + v_quantity,
              'Customer return', 'order_item', v_matched_order_item_id, auth.uid());
      if v_damaged then
        -- Came back unsellable: off the shelf again, as a loss at its cost.
        update products set stock_quantity = stock_quantity - v_quantity where id = v_product_id;
        insert into inventory_transactions (business_id, product_id, type, quantity, previous_quantity, new_quantity, reason, reference_type, reference_id, created_by, unit_cost)
        values (v_business_id, v_product_id, 'loss', -v_quantity, v_current_stock + v_quantity, v_current_stock,
                'Damaged (returned)', 'return', v_return_id, auth.uid(), coalesce(v_unit_cost, 0));
      end if;
    end if;
  end loop;

  if v_no_receipt_max is not null and v_no_receipt > v_no_receipt_max then
    raise exception 'RETURN_NO_RECEIPT_OVER_LIMIT: You can refund at most Rs. % for items without a receipt.', v_no_receipt_max;
  end if;

  if v_deduction_type = 'percentage' then
    v_deduction := round(v_gross * (v_deduction_value / 100), 2);
  else
    if v_deduction_value > v_gross then
      raise exception 'RETURN_BAD_DEDUCTION: The deduction can''t be more than the return amount.';
    end if;
    v_deduction := round(v_deduction_value, 2);
  end if;
  v_net := round(greatest(v_gross - v_deduction, 0), 2);

  if p_customer_id is not null and v_net > 0 then
    select coalesce(sum(total - amount_paid - credited_amount), 0) into v_customer_due
    from orders
    where business_id = v_business_id and customer_id = p_customer_id and status = 'completed'
      and total - amount_paid - credited_amount > 0;
    v_credit := least(v_net, v_customer_due);
  end if;
  v_cash_refund := v_net - v_credit;

  if not p_dry_run then
    if v_credit > 0 then
      v_remaining := v_credit;
      for v_ord in
        select id, total - amount_paid - credited_amount as due
        from orders
        where business_id = v_business_id and customer_id = p_customer_id and status = 'completed'
          and total - amount_paid - credited_amount > 0
        order by created_at asc
      loop
        exit when v_remaining <= 0;
        v_apply := least(v_remaining, v_ord.due);
        update orders set credited_amount = credited_amount + v_apply, updated_at = now() where id = v_ord.id;
        insert into return_credit_allocations (business_id, return_id, order_id, amount) values (v_business_id, v_return_id, v_ord.id, v_apply);
        v_remaining := v_remaining - v_apply;
      end loop;
    end if;
    if v_cash_refund > 0 then
      insert into refunds (business_id, return_id, customer_id, amount, payment_method, reason, refunded_by)
      values (v_business_id, v_return_id, p_customer_id, v_cash_refund, v_refund_method, 'return', auth.uid());
    end if;
    update returns set gross_amount = v_gross, deduction_type = v_deduction_type, deduction_value = v_deduction_value,
      deduction_amount = v_deduction, net_amount = v_net, credit_applied = v_credit, cash_refunded = v_cash_refund,
      refund_method = v_refund_method, no_receipt_amount = v_no_receipt
    where id = v_return_id;
  end if;

  v_result := jsonb_build_object('return_id', v_return_id, 'return_number', v_return_number, 'items', v_line_items,
    'gross_amount', v_gross, 'deduction_amount', v_deduction, 'net_amount', v_net, 'customer_due', v_customer_due,
    'credit_applied', v_credit, 'cash_refund', v_cash_refund, 'no_receipt_amount', v_no_receipt, 'no_receipt_percent', v_no_receipt_pct);
  if p_client_ref is not null and not p_dry_run then
    insert into client_operations (business_id, client_ref, kind, result) values (v_business_id, p_client_ref, 'return', v_result);
  end if;
  return v_result;
end;
$function$;

-- ---------------------------------------------------------------- stock

-- Reasons (new app): Damaged, Expired, Lost / Stolen, Count short = a loss at
-- cost; Found extra = the same money over more pieces; Entry mistake = only
-- the number. Older apps still send Stock received / Correction / Other.
create or replace function public.adjust_stock(p_product_id uuid, p_quantity_change numeric, p_reason text, p_total_cost numeric default null)
 returns void
 language plpgsql
 security definer
 set search_path to 'public'
as $function$
declare
  v_business_id uuid;
  v_current_stock numeric;
  v_new_stock numeric;
  v_current_cost numeric;
  v_new_cost numeric;
  v_type text;
  v_unit_type text;
begin
  select business_id, stock_quantity, cost_price, unit_type into v_business_id, v_current_stock, v_current_cost, v_unit_type
  from products where id = p_product_id for update;
  if v_business_id is null then raise exception 'Product not found'; end if;

  if not has_permission(v_business_id, 'inventory', 'edit') then
    raise exception 'You do not have permission to adjust inventory';
  end if;

  if p_quantity_change is null or p_quantity_change = 0 then
    raise exception 'Enter a quantity to add or remove';
  end if;
  if v_unit_type in ('each', 'pack') and p_quantity_change <> trunc(p_quantity_change) then
    raise exception 'STOCK_BAD_QUANTITY: This product is counted in whole pieces.';
  end if;

  v_new_stock := v_current_stock + p_quantity_change;
  if v_new_stock < 0 then raise exception 'Stock cannot go below zero'; end if;

  if p_quantity_change > 0 and p_total_cost is not null and p_total_cost >= 0 then
    -- Stock bought outside a purchase: average in what it cost.
    v_new_cost := case when v_current_stock > 0
      then ((v_current_stock * v_current_cost) + p_total_cost) / v_new_stock
      else p_total_cost / p_quantity_change end;
    update products set stock_quantity = v_new_stock, cost_price = round(v_new_cost, 4), updated_at = now() where id = p_product_id;
  elsif p_quantity_change > 0 and p_reason = 'Found extra' and v_current_stock > 0 then
    -- Nothing more was paid: the same money now covers more pieces.
    v_new_cost := v_current_stock * v_current_cost / v_new_stock;
    update products set stock_quantity = v_new_stock, cost_price = round(v_new_cost, 4), updated_at = now() where id = p_product_id;
  else
    update products set stock_quantity = v_new_stock, updated_at = now() where id = p_product_id;
  end if;

  v_type := case
    when p_quantity_change < 0 and p_reason in ('Damaged', 'Expired', 'Lost / Stolen', 'Lost', 'Count short') then 'loss'
    else 'manual_adjustment'
  end;

  insert into inventory_transactions (business_id, product_id, type, quantity, previous_quantity, new_quantity, reason, created_by, unit_cost)
  values (v_business_id, p_product_id, v_type, p_quantity_change, v_current_stock, v_new_stock, p_reason, auth.uid(), v_current_cost);
end;
$function$;

-- Sets stock to what was counted on the shelf; the difference is worked out
-- here, so a sale made meanwhile is not undone.
create or replace function public.set_stock_count(p_product_id uuid, p_counted numeric, p_reason text)
 returns numeric
 language plpgsql
 security definer
 set search_path to 'public'
as $function$
declare
  v_stock numeric;
begin
  select stock_quantity into v_stock from products where id = p_product_id for update;
  if not found then raise exception 'Product not found'; end if;
  if p_counted is null or p_counted < 0 then raise exception 'STOCK_BAD_QUANTITY: Enter the number on the shelf.'; end if;
  if p_counted = v_stock then return 0; end if;
  perform adjust_stock(p_product_id, p_counted - v_stock, p_reason, null);
  return p_counted - v_stock;
end;
$function$;
revoke execute on function public.set_stock_count(uuid, numeric, text) from public, anon;
grant execute on function public.set_stock_count(uuid, numeric, text) to authenticated;

-- ---------------------------------------------------------------- suppliers

drop function if exists public.cancel_purchase(uuid);
create function public.cancel_purchase(p_purchase_id uuid, p_money_back boolean default true)
 returns void
 language plpgsql
 security definer
 set search_path to 'public'
as $function$
declare
  v_p purchases%rowtype;
  v_item record;
  v_prod record;
  v_left numeric;
  v_refunded boolean;
begin
  select * into v_p from purchases where id = p_purchase_id for update;
  if not found then raise exception 'Purchase not found'; end if;
  if not has_permission(v_p.business_id, 'purchases', 'add') then
    raise exception 'You do not have permission to cancel purchases';
  end if;
  if v_p.status = 'cancelled' then raise exception 'This purchase is already cancelled'; end if;
  if v_p.supplier_id is not null and v_p.kind = 'purchase' and exists (
    select 1 from purchase_returns where supplier_id = v_p.supplier_id and created_at > v_p.created_at
  ) then
    raise exception 'PURCHASE_CANT_CANCEL: Stock was returned to this supplier after this purchase, so it can''t be cancelled. Use Return stock for any other corrections.';
  end if;

  for v_item in select pi.product_id, pi.quantity, pi.subtotal from purchase_items pi where pi.purchase_id = p_purchase_id loop
    select name, stock_quantity, cost_price into v_prod from products where id = v_item.product_id for update;
    if v_prod.stock_quantity < v_item.quantity then
      raise exception 'PURCHASE_CANT_CANCEL: Part of % from this purchase is already sold (only % left), so it can''t be cancelled. Return the rest to the supplier instead.', v_prod.name, v_prod.stock_quantity;
    end if;
    v_left := v_prod.stock_quantity - v_item.quantity;
    update products set stock_quantity = v_left,
      cost_price = case when v_left > 0 then greatest(round((v_prod.stock_quantity * v_prod.cost_price - v_item.subtotal) / v_left, 4), 0) else v_prod.cost_price end,
      updated_at = now()
    where id = v_item.product_id;
    insert into inventory_transactions (business_id, product_id, type, quantity, previous_quantity, new_quantity, reason, reference_type, reference_id, created_by)
    values (v_p.business_id, v_item.product_id, 'purchase_cancelled', -v_item.quantity, v_prod.stock_quantity, v_left,
            'Cancelled ' || v_p.purchase_number, 'purchase', p_purchase_id, auth.uid());
  end loop;

  -- Money already paid for it: back in hand, or left with the supplier.
  v_refunded := null;
  if v_p.amount_paid > 0 then
    if p_money_back or v_p.supplier_id is null then
      v_refunded := true;
    else
      v_refunded := false;
      insert into supplier_payments (business_id, supplier_id, amount, payment_method, notes, created_by, is_credit)
      values (v_p.business_id, v_p.supplier_id, v_p.amount_paid, 'other', 'Credit from cancelled ' || v_p.purchase_number, auth.uid(), true);
    end if;
  end if;

  update purchases set status = 'cancelled', cancelled_at = now(), cancel_refunded = v_refunded where id = p_purchase_id;
  perform log_activity(v_p.business_id, 'purchase_cancelled', jsonb_build_object('purchase', v_p.purchase_number, 'total', v_p.total));
end;
$function$;
revoke execute on function public.cancel_purchase(uuid, boolean) from public, anon;
grant execute on function public.cancel_purchase(uuid, boolean) to authenticated;

create or replace function public.get_suppliers_with_balance(p_business_id uuid)
 returns table(id uuid, name text, phone text, total_purchases numeric, total_paid numeric, total_returned numeric, balance numeric, last_purchase_at timestamp with time zone)
 language plpgsql
 stable security definer
 set search_path to 'public'
as $function$
begin
  if not has_permission(p_business_id, 'purchases', 'view') then
    raise exception 'You do not have permission to view suppliers';
  end if;
  return query
  select s.id, s.name, s.phone,
    coalesce(pu.total, 0),
    coalesce(pu.paid, 0) + coalesce(sp.paid, 0) - coalesce(sr.amount, 0),
    coalesce(pr.total, 0),
    coalesce(pu.total, 0) - coalesce(pu.paid, 0) - coalesce(sp.paid, 0) - coalesce(pr.total, 0) + coalesce(sr.amount, 0),
    pu.last_at
  from suppliers s
  left join (select supplier_id, sum(total) as total, sum(amount_paid) as paid, max(created_at) filter (where kind = 'purchase') as last_at
             from purchases where business_id = p_business_id and status <> 'cancelled' group by supplier_id) pu on pu.supplier_id = s.id
  left join (select supplier_id, sum(amount) as paid from supplier_payments where business_id = p_business_id group by supplier_id) sp on sp.supplier_id = s.id
  left join (select supplier_id, sum(total) as total from purchase_returns where business_id = p_business_id group by supplier_id) pr on pr.supplier_id = s.id
  left join (select supplier_id, sum(amount) as amount from supplier_refunds where business_id = p_business_id group by supplier_id) sr on sr.supplier_id = s.id
  where s.business_id = p_business_id
  order by s.name;
end;
$function$;

-- Money the supplier gave back (after returns or a cancelled purchase).
create or replace function public.record_supplier_refund(p_supplier_id uuid, p_amount numeric, p_payment_method text default 'cash', p_notes text default null)
 returns void
 language plpgsql
 security definer
 set search_path to 'public'
as $function$
declare
  v_business_id uuid;
  v_balance numeric;
begin
  select business_id into v_business_id from suppliers where id = p_supplier_id;
  if v_business_id is null then raise exception 'Supplier not found'; end if;
  if not has_permission(v_business_id, 'purchases', 'add') then
    raise exception 'You do not have permission to record supplier money';
  end if;
  if p_amount is null or p_amount <= 0 then raise exception 'SUPPLIER_BAD_PAYMENT: Enter an amount more than 0.'; end if;
  select balance into v_balance from get_suppliers_with_balance(v_business_id) where id = p_supplier_id;
  if round(p_amount, 2) > round(greatest(-coalesce(v_balance, 0), 0), 2) then
    raise exception 'SUPPLIER_REFUND_TOO_MUCH: This supplier only owes you Rs. %.', round(greatest(-coalesce(v_balance, 0), 0), 2);
  end if;
  insert into supplier_refunds (business_id, supplier_id, amount, payment_method, notes, created_by)
  values (v_business_id, p_supplier_id, round(p_amount, 2), coalesce(nullif(p_payment_method, ''), 'cash'), nullif(trim(p_notes), ''), auth.uid());
end;
$function$;
revoke execute on function public.record_supplier_refund(uuid, numeric, text, text) from public, anon;
grant execute on function public.record_supplier_refund(uuid, numeric, text, text) to authenticated;

-- Old dues to a supplier from before the app.
create or replace function public.add_supplier_opening_balance(p_supplier_id uuid, p_amount numeric, p_note text default null)
 returns uuid
 language plpgsql
 security definer
 set search_path to 'public'
as $function$
declare
  v_business_id uuid;
  v_id uuid;
  v_n integer;
begin
  select business_id into v_business_id from suppliers where id = p_supplier_id;
  if v_business_id is null then raise exception 'Supplier not found'; end if;
  if not has_permission(v_business_id, 'purchases', 'add') then
    raise exception 'You do not have permission to change this supplier''s khata';
  end if;
  if p_amount is null or p_amount <= 0 then raise exception 'OPENING_BAD_AMOUNT: Enter an amount more than 0.'; end if;
  select count(*) + 1 into v_n from purchases where business_id = v_business_id and kind = 'opening_balance';
  insert into purchases (business_id, supplier_id, purchase_number, kind, subtotal, total, amount_paid, payment_method, notes, created_by)
  values (v_business_id, p_supplier_id, 'OB-' || lpad(v_n::text, 3, '0'), 'opening_balance', round(p_amount, 2), round(p_amount, 2), 0, 'cash',
          coalesce(nullif(trim(p_note), ''), 'Old balance'), auth.uid())
  returning id into v_id;
  return v_id;
end;
$function$;
revoke execute on function public.add_supplier_opening_balance(uuid, numeric, text) from public, anon;
grant execute on function public.add_supplier_opening_balance(uuid, numeric, text) to authenticated;

-- What is still unpaid on each purchase, after supplier payments and returns
-- (oldest purchase paid first).
create or replace function public.get_purchase_dues(p_business_id uuid)
 returns table(purchase_id uuid, due_left numeric)
 language plpgsql
 stable security definer
 set search_path to 'public'
as $function$
begin
  if not has_permission(p_business_id, 'purchases', 'view') then
    raise exception 'You do not have permission to view purchases';
  end if;
  return query
  with p as (
    select pu.id, pu.supplier_id, pu.created_at, greatest(pu.total - pu.amount_paid, 0) as due
    from purchases pu
    where pu.business_id = p_business_id and pu.status <> 'cancelled' and pu.supplier_id is not null
  ), pool as (
    select s.id as supplier_id, greatest(
      coalesce((select sum(amount) from supplier_payments x where x.supplier_id = s.id), 0)
      + coalesce((select sum(total) from purchase_returns x where x.supplier_id = s.id), 0)
      - coalesce((select sum(amount) from supplier_refunds x where x.supplier_id = s.id), 0), 0) as credit
    from suppliers s where s.business_id = p_business_id
  ), run as (
    select p.id, p.due, coalesce(pool.credit, 0) as credit,
      sum(p.due) over (partition by p.supplier_id order by p.created_at, p.id) as upto
    from p left join pool on pool.supplier_id = p.supplier_id
  )
  select run.id, round(greatest(0, least(run.due, run.upto - run.credit)), 2) from run;
end;
$function$;
revoke execute on function public.get_purchase_dues(uuid) from public, anon;
grant execute on function public.get_purchase_dues(uuid) to authenticated;

create or replace function public.get_purchase_report(p_business_id uuid, p_start_date date, p_end_date date)
 returns jsonb
 language plpgsql
 stable security definer
 set search_path to 'public'
as $function$
begin
  if not (has_permission(p_business_id, 'reports', 'view') or has_permission(p_business_id, 'purchases', 'view')) then
    raise exception 'You do not have permission to view reports';
  end if;
  return jsonb_build_object(
    'purchases', (select coalesce(sum(total), 0) from purchases where business_id = p_business_id and status <> 'cancelled' and kind = 'purchase'
                  and (created_at at time zone 'Asia/Karachi')::date between p_start_date and p_end_date),
    'supplier_payments', (select coalesce(sum(amount), 0) from supplier_payments where business_id = p_business_id and not is_credit
                  and (created_at at time zone 'Asia/Karachi')::date between p_start_date and p_end_date),
    'supplier_refunds', (select coalesce(sum(amount), 0) from supplier_refunds where business_id = p_business_id
                  and (created_at at time zone 'Asia/Karachi')::date between p_start_date and p_end_date),
    'returned_to_suppliers', (select coalesce(sum(total), 0) from purchase_returns where business_id = p_business_id
                  and (created_at at time zone 'Asia/Karachi')::date between p_start_date and p_end_date),
    'owed_to_suppliers', case when has_permission(p_business_id, 'purchases', 'view')
      then (select coalesce(sum(greatest(balance, 0)), 0) from get_suppliers_with_balance(p_business_id)) else null end
  );
end;
$function$;

-- ---------------------------------------------------------------- reports

create or replace function public.get_report(p_business_id uuid, p_start_date date, p_end_date date)
 returns jsonb
 language plpgsql
 security definer
 set search_path to 'public'
as $function$
declare
  v_business_id uuid := p_business_id;
  v_total_sales numeric := 0; v_order_count integer := 0; v_avg_order numeric := 0;
  v_revenue numeric := 0; v_cogs numeric := 0; v_gross_profit numeric := 0; v_expenses numeric := 0; v_net_profit numeric := 0;
  v_returns_revenue numeric := 0; v_returns_cogs numeric := 0;
  v_top_products jsonb; v_expense_categories jsonb; v_payment_breakdown jsonb;
  v_stock_loss numeric := 0; v_stock_loss_items jsonb; v_no_receipt numeric := 0; v_no_receipt_count integer := 0;
  v_missing_cost integer := 0;
begin
  if not has_permission(v_business_id, 'reports', 'view') then
    raise exception 'You do not have permission to view reports';
  end if;

  select coalesce(sum(total), 0), count(*) into v_total_sales, v_order_count
  from orders where business_id = v_business_id and kind = 'sale' and status = 'completed'
    and (created_at at time zone 'Asia/Karachi')::date between p_start_date and p_end_date;

  select coalesce(sum(oi.unit_cost * oi.quantity), 0) into v_cogs
  from order_items oi join orders o on o.id = oi.order_id
  where o.business_id = v_business_id and o.status = 'completed'
    and (o.created_at at time zone 'Asia/Karachi')::date between p_start_date and p_end_date;

  select count(distinct oi.product_id) into v_missing_cost
  from order_items oi join orders o on o.id = oi.order_id
  where o.business_id = v_business_id and o.status = 'completed' and coalesce(oi.unit_cost, 0) = 0 and oi.unit_price > 0
    and (o.created_at at time zone 'Asia/Karachi')::date between p_start_date and p_end_date;

  select coalesce(sum(net_amount), 0) into v_returns_revenue
  from returns where business_id = v_business_id and (created_at at time zone 'Asia/Karachi')::date between p_start_date and p_end_date;

  select coalesce(sum(ri.unit_cost * ri.quantity), 0) into v_returns_cogs
  from return_items ri join returns r on r.id = ri.return_id
  where r.business_id = v_business_id and (r.created_at at time zone 'Asia/Karachi')::date between p_start_date and p_end_date;

  select coalesce(sum(no_receipt_amount), 0), count(*) filter (where no_receipt_amount > 0) into v_no_receipt, v_no_receipt_count
  from returns where business_id = v_business_id and (created_at at time zone 'Asia/Karachi')::date between p_start_date and p_end_date;

  v_revenue := v_total_sales - v_returns_revenue;
  v_cogs := v_cogs - v_returns_cogs;
  v_avg_order := case when v_order_count > 0 then v_total_sales / v_order_count else 0 end;
  v_gross_profit := v_revenue - v_cogs;

  select coalesce(sum(amount), 0) into v_expenses
  from expenses where business_id = v_business_id and date between p_start_date and p_end_date;

  select coalesce(sum(-it.quantity * coalesce(it.unit_cost, 0)), 0) into v_stock_loss
  from inventory_transactions it
  where it.business_id = v_business_id and it.type = 'loss'
    and (it.created_at at time zone 'Asia/Karachi')::date between p_start_date and p_end_date;

  select coalesce(jsonb_agg(row_to_json(t)), '[]'::jsonb) into v_stock_loss_items from (
    select p.name, it.reason, sum(-it.quantity) as quantity, sum(-it.quantity * coalesce(it.unit_cost, 0)) as amount
    from inventory_transactions it join products p on p.id = it.product_id
    where it.business_id = v_business_id and it.type = 'loss'
      and (it.created_at at time zone 'Asia/Karachi')::date between p_start_date and p_end_date
    group by p.name, it.reason order by amount desc limit 10
  ) t;

  v_net_profit := v_gross_profit - v_expenses - v_stock_loss;

  select coalesce(jsonb_agg(row_to_json(t)), '[]'::jsonb) into v_top_products from (
    select p.name, sum(oi.quantity) as quantity_sold, sum(oi.subtotal) as revenue
    from order_items oi join orders o on o.id = oi.order_id join products p on p.id = oi.product_id
    where o.business_id = v_business_id and o.status = 'completed'
      and (o.created_at at time zone 'Asia/Karachi')::date between p_start_date and p_end_date
    group by p.name order by quantity_sold desc limit 5
  ) t;

  select coalesce(jsonb_agg(row_to_json(t)), '[]'::jsonb) into v_expense_categories from (
    select category, sum(amount) as total from expenses
    where business_id = v_business_id and date between p_start_date and p_end_date
    group by category order by total desc
  ) t;

  select coalesce(jsonb_object_agg(payment_method, total), '{}'::jsonb) into v_payment_breakdown from (
    select payment_method, sum(amt) as total from (
      select payment_method, amount as amt from order_payments
      where business_id = v_business_id and (received_at at time zone 'Asia/Karachi')::date between p_start_date and p_end_date
      union all
      select payment_method, amount from customer_payments
      where business_id = v_business_id and (created_at at time zone 'Asia/Karachi')::date between p_start_date and p_end_date
      union all
      select payment_method, -amount from refunds
      where business_id = v_business_id and (refunded_at at time zone 'Asia/Karachi')::date between p_start_date and p_end_date
    ) m group by payment_method
  ) t;

  return jsonb_build_object(
    'total_sales', v_revenue, 'gross_sales', v_total_sales, 'returns', v_returns_revenue,
    'no_receipt_returns', v_no_receipt, 'no_receipt_return_count', v_no_receipt_count,
    'order_count', v_order_count, 'avg_order_value', v_avg_order,
    'revenue', v_revenue, 'cogs', v_cogs, 'gross_profit', v_gross_profit,
    'expenses', v_expenses, 'stock_loss', v_stock_loss, 'stock_loss_items', v_stock_loss_items,
    'net_profit', v_net_profit, 'top_products', v_top_products, 'expense_categories', v_expense_categories,
    'payment_breakdown', v_payment_breakdown, 'products_missing_cost', v_missing_cost);
end;
$function$;

create or replace function public.get_dashboard_stats(p_business_id uuid)
 returns table(today_sales numeric, today_returns numeric, today_orders integer, today_expenses numeric, today_profit numeric, total_outstanding numeric, payment_breakdown jsonb)
 language plpgsql
 security definer
 set search_path to 'public'
as $function$
declare
  v_business_id uuid := p_business_id;
  v_today date := (now() at time zone 'Asia/Karachi')::date;
  v_sales numeric := 0; v_cogs numeric := 0; v_expenses numeric := 0; v_order_count integer := 0;
  v_returns_revenue numeric := 0; v_returns_cogs numeric := 0; v_outstanding numeric := 0; v_stock_loss numeric := 0;
  v_breakdown jsonb;
begin
  if not has_permission(v_business_id, 'dashboard', 'view') then
    raise exception 'You do not have permission to view the dashboard';
  end if;
  select coalesce(sum(o.total), 0), count(*) into v_sales, v_order_count
  from orders o where o.business_id = v_business_id and o.kind = 'sale' and o.status = 'completed'
    and (o.created_at at time zone 'Asia/Karachi')::date = v_today;
  select coalesce(sum(oi.unit_cost * oi.quantity), 0) into v_cogs
  from order_items oi join orders o on o.id = oi.order_id
  where o.business_id = v_business_id and o.status = 'completed' and (o.created_at at time zone 'Asia/Karachi')::date = v_today;
  select coalesce(sum(net_amount), 0) into v_returns_revenue
  from returns where business_id = v_business_id and (created_at at time zone 'Asia/Karachi')::date = v_today;
  select coalesce(sum(ri.unit_cost * ri.quantity), 0) into v_returns_cogs
  from return_items ri join returns r on r.id = ri.return_id
  where r.business_id = v_business_id and (r.created_at at time zone 'Asia/Karachi')::date = v_today;
  select coalesce(sum(amount), 0) into v_expenses from expenses where business_id = v_business_id and date = v_today;
  select coalesce(sum(-it.quantity * coalesce(it.unit_cost, 0)), 0) into v_stock_loss
  from inventory_transactions it
  where it.business_id = v_business_id and it.type = 'loss' and (it.created_at at time zone 'Asia/Karachi')::date = v_today;
  select greatest(coalesce(sum(greatest(total - amount_paid - credited_amount, 0)), 0)
         - coalesce((select sum(amount - applied) from customer_payments where business_id = v_business_id), 0), 0)
    into v_outstanding
  from orders where business_id = v_business_id and status = 'completed';
  select coalesce(jsonb_object_agg(payment_method, total), '{}'::jsonb) into v_breakdown from (
    select payment_method, sum(amt) as total from (
      select payment_method, amount as amt from order_payments
      where business_id = v_business_id and (received_at at time zone 'Asia/Karachi')::date = v_today
      union all
      select payment_method, amount from customer_payments
      where business_id = v_business_id and (created_at at time zone 'Asia/Karachi')::date = v_today
      union all
      select payment_method, -amount from refunds
      where business_id = v_business_id and (refunded_at at time zone 'Asia/Karachi')::date = v_today
    ) m group by payment_method
  ) t;
  return query select v_sales, v_returns_revenue, v_order_count, v_expenses,
    (v_sales - v_returns_revenue) - (v_cogs - v_returns_cogs) - v_expenses - v_stock_loss, v_outstanding, v_breakdown;
end;
$function$;

create or replace function public.get_sales_chart(p_business_id uuid, p_days integer default 7)
 returns table(day date, total numeric)
 language plpgsql
 security definer
 set search_path to 'public'
as $function$
declare
  v_business_id uuid := p_business_id;
  v_today date := (now() at time zone 'Asia/Karachi')::date;
begin
  if not has_permission(v_business_id, 'dashboard', 'view') then
    raise exception 'You do not have permission to view the dashboard';
  end if;
  return query
  select d::date as day, coalesce(sum(o.total), 0) as total
  from generate_series(v_today - (p_days - 1), v_today, interval '1 day') d
  left join orders o on o.business_id = v_business_id and o.kind = 'sale'
    and (o.created_at at time zone 'Asia/Karachi')::date = d::date and o.status = 'completed'
  group by d order by d;
end;
$function$;

-- ---------------------------------------------------------------- cash drawer

create or replace function public.add_cash_entry(p_business_id uuid, p_kind text, p_amount numeric, p_note text default null, p_date date default null)
 returns uuid
 language plpgsql
 security definer
 set search_path to 'public'
as $function$
declare
  v_id uuid;
begin
  if p_kind not in ('opening', 'count', 'withdrawal', 'deposit') then raise exception 'Unknown cash entry'; end if;
  if p_kind in ('withdrawal', 'deposit') then
    if not is_business_owner(p_business_id) then raise exception 'CASH_OWNER_ONLY: Only the owner can take money out or put money in.'; end if;
  elsif not has_permission(p_business_id, 'reports', 'view') then
    raise exception 'You do not have permission to manage the cash drawer';
  end if;
  if p_amount is null or p_amount < 0 or (p_kind in ('withdrawal', 'deposit') and p_amount = 0) then
    raise exception 'CASH_BAD_AMOUNT: Enter a valid amount.';
  end if;
  insert into cash_entries (business_id, kind, amount, entry_date, note, created_by)
  values (p_business_id, p_kind, round(p_amount, 2), coalesce(p_date, (now() at time zone 'Asia/Karachi')::date), nullif(trim(p_note), ''), auth.uid())
  returning id into v_id;
  return v_id;
end;
$function$;
revoke execute on function public.add_cash_entry(uuid, text, numeric, text, date) from public, anon;
grant execute on function public.add_cash_entry(uuid, text, numeric, text, date) to authenticated;

create or replace function public.delete_cash_entry(p_id uuid)
 returns void
 language plpgsql
 security definer
 set search_path to 'public'
as $function$
declare
  v_business_id uuid;
begin
  select business_id into v_business_id from cash_entries where id = p_id;
  if v_business_id is null then raise exception 'Entry not found'; end if;
  if not is_business_owner(v_business_id) then raise exception 'CASH_OWNER_ONLY: Only the owner can delete cash entries.'; end if;
  delete from cash_entries where id = p_id;
end;
$function$;
revoke execute on function public.delete_cash_entry(uuid) from public, anon;
grant execute on function public.delete_cash_entry(uuid) to authenticated;

-- One day of the cash drawer: only money that moved as cash.
create or replace function public.get_cash_book(p_business_id uuid, p_date date)
 returns jsonb
 language plpgsql
 stable security definer
 set search_path to 'public'
as $function$
declare
  b uuid := p_business_id;
  d date := p_date;
  v_opening numeric;
  v_opening_from text;
  v_in jsonb;
  v_out jsonb;
  v_in_total numeric;
  v_out_total numeric;
  v_count numeric;
  v_entries jsonb;
begin
  if not has_permission(b, 'reports', 'view') then
    raise exception 'You do not have permission to view the cash drawer';
  end if;

  select amount into v_opening from cash_entries where business_id = b and kind = 'opening' and entry_date = d order by created_at desc limit 1;
  if v_opening is not null then
    v_opening_from := 'entered';
  else
    select amount into v_opening from cash_entries where business_id = b and kind = 'count' and entry_date < d order by entry_date desc, created_at desc limit 1;
    v_opening_from := case when v_opening is null then 'none' else 'last_count' end;
  end if;

  select jsonb_build_object(
    'sales', coalesce((select sum(amount) from order_payments where business_id = b and payment_method = 'cash' and (received_at at time zone 'Asia/Karachi')::date = d), 0),
    'advances', coalesce((select sum(amount) from customer_payments where business_id = b and payment_method = 'cash' and (created_at at time zone 'Asia/Karachi')::date = d), 0),
    'supplier_refunds', coalesce((select sum(amount) from supplier_refunds where business_id = b and payment_method = 'cash' and (created_at at time zone 'Asia/Karachi')::date = d), 0),
    'purchase_cancel_refunds', coalesce((select sum(amount_paid) from purchases where business_id = b and status = 'cancelled' and cancel_refunded and payment_method = 'cash' and (cancelled_at at time zone 'Asia/Karachi')::date = d), 0),
    'deposits', coalesce((select sum(amount) from cash_entries where business_id = b and kind = 'deposit' and entry_date = d), 0)
  ) into v_in;

  select jsonb_build_object(
    'refunds', coalesce((select sum(amount) from refunds where business_id = b and payment_method = 'cash' and (refunded_at at time zone 'Asia/Karachi')::date = d), 0),
    'expenses', coalesce((select sum(amount) from expenses where business_id = b and payment_method = 'cash' and date = d), 0),
    'supplier_payments', coalesce((select sum(amount) from supplier_payments where business_id = b and not is_credit and payment_method = 'cash' and (created_at at time zone 'Asia/Karachi')::date = d), 0),
    'purchases_paid', coalesce((select sum(amount_paid) from purchases where business_id = b and kind = 'purchase' and payment_method = 'cash' and (created_at at time zone 'Asia/Karachi')::date = d), 0),
    'withdrawals', coalesce((select sum(amount) from cash_entries where business_id = b and kind = 'withdrawal' and entry_date = d), 0)
  ) into v_out;

  select sum(value::numeric) into v_in_total from jsonb_each_text(v_in);
  select sum(value::numeric) into v_out_total from jsonb_each_text(v_out);

  select amount into v_count from cash_entries where business_id = b and kind = 'count' and entry_date = d order by created_at desc limit 1;

  select coalesce(jsonb_agg(jsonb_build_object('id', id, 'kind', kind, 'amount', amount, 'note', note, 'created_at', created_at) order by created_at), '[]'::jsonb)
    into v_entries
  from cash_entries where business_id = b and entry_date = d;

  return jsonb_build_object(
    'date', d,
    'opening', coalesce(v_opening, 0), 'opening_from', v_opening_from,
    'cash_in', v_in, 'cash_out', v_out, 'in_total', v_in_total, 'out_total', v_out_total,
    'expected', coalesce(v_opening, 0) + v_in_total - v_out_total,
    'counted', v_count,
    'difference', case when v_count is null then null else v_count - (coalesce(v_opening, 0) + v_in_total - v_out_total) end,
    'entries', v_entries);
end;
$function$;
revoke execute on function public.get_cash_book(uuid, date) from public, anon;
grant execute on function public.get_cash_book(uuid, date) to authenticated;
