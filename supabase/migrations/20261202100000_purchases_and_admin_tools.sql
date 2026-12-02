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
  p_amount_paid numeric default null, p_payment_method text default 'cash', p_notes text default null)
 returns jsonb
 language plpgsql
 security definer
 set search_path to 'public'
as $function$
declare
  v_purchase_id uuid;
  v_number text;
  v_seq integer;
  v_total numeric := 0;
  v_paid numeric;
  v_item jsonb;
  v_product record;
  v_qty numeric;
  v_cost numeric;
  v_line numeric;
  v_new_cost numeric;
begin
  if not has_permission(p_business_id, 'purchases', 'add') then
    raise exception 'You do not have permission to record purchases';
  end if;
  if p_supplier_id is not null and not exists (select 1 from suppliers where id = p_supplier_id and business_id = p_business_id) then
    raise exception 'Invalid supplier';
  end if;
  if p_items is null or jsonb_typeof(p_items) <> 'array' or jsonb_array_length(p_items) = 0 then
    raise exception 'PURCHASE_EMPTY: Add at least one product to the purchase.';
  end if;

  for v_item in select * from jsonb_array_elements(p_items) loop
    select name, unit_type into v_product from products
    where id = (v_item->>'product_id')::uuid and business_id = p_business_id;
    if not found then raise exception 'Invalid product in purchase'; end if;
    v_qty := (v_item->>'quantity')::numeric;
    v_cost := (v_item->>'unit_cost')::numeric;
    if v_qty is null or v_qty <= 0 then
      raise exception 'PURCHASE_BAD_QUANTITY: The quantity of % must be more than 0.', v_product.name;
    end if;
    if v_product.unit_type in ('each', 'pack') and v_qty <> trunc(v_qty) then
      raise exception 'PURCHASE_BAD_QUANTITY: % is counted in whole pieces, so its quantity can''t be %.', v_product.name, v_qty;
    end if;
    if v_cost is null or v_cost < 0 then
      raise exception 'PURCHASE_BAD_COST: Enter the cost of %.', v_product.name;
    end if;
    v_total := v_total + round(v_qty * v_cost, 2);
  end loop;

  v_paid := round(coalesce(p_amount_paid, v_total), 2);
  if v_paid < 0 or v_paid > v_total then
    raise exception 'PURCHASE_BAD_PAYMENT: The amount paid must be between 0 and the purchase total.';
  end if;
  if p_supplier_id is null and v_paid < v_total then
    raise exception 'PURCHASE_SUPPLIER_REQUIRED: Choose a supplier to buy on credit.';
  end if;

  update businesses set next_purchase_number = next_purchase_number + 1
  where id = p_business_id returning next_purchase_number - 1 into v_seq;
  v_number := 'PUR-' || lpad(v_seq::text, 4, '0');

  insert into purchases (business_id, supplier_id, purchase_number, total, amount_paid, payment_method, notes, created_by)
  values (p_business_id, p_supplier_id, v_number, v_total, v_paid, coalesce(nullif(p_payment_method, ''), 'cash'), nullif(trim(p_notes), ''), auth.uid())
  returning id into v_purchase_id;

  for v_item in select * from jsonb_array_elements(p_items) loop
    v_qty := (v_item->>'quantity')::numeric;
    v_cost := (v_item->>'unit_cost')::numeric;
    v_line := round(v_qty * v_cost, 2);
    select stock_quantity, cost_price into v_product from products where id = (v_item->>'product_id')::uuid for update;

    v_new_cost := case
      when v_product.stock_quantity > 0 then
        round((v_product.stock_quantity * v_product.cost_price + v_qty * v_cost) / (v_product.stock_quantity + v_qty), 4)
      else v_cost end;

    insert into purchase_items (purchase_id, product_id, quantity, unit_cost, subtotal)
    values (v_purchase_id, (v_item->>'product_id')::uuid, v_qty, v_cost, v_line);

    update products set stock_quantity = stock_quantity + v_qty, cost_price = v_new_cost, updated_at = now()
    where id = (v_item->>'product_id')::uuid;

    insert into inventory_transactions (business_id, product_id, type, quantity, previous_quantity, new_quantity, reason, reference_type, reference_id, created_by, unit_cost)
    values (p_business_id, (v_item->>'product_id')::uuid, 'purchase', v_qty, v_product.stock_quantity, v_product.stock_quantity + v_qty,
            'Purchase ' || v_number, 'purchase', v_purchase_id, auth.uid(), v_cost);
  end loop;

  return jsonb_build_object('purchase_id', v_purchase_id, 'purchase_number', v_number, 'total', v_total, 'amount_paid', v_paid);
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
