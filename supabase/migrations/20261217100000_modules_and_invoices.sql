-- Modules: each shop pays for the parts of the app it uses.
--
-- * subscriptions.modules lists the modules a shop has. Null means every
--   module, so trials and every shop from before this change keep the whole
--   app. Only the platform admin sets it (members can only read
--   subscriptions).
-- * module_prices holds the monthly price of each module, set from the
--   admin panel. Packs are plan_presets with a list of modules.
-- * has_permission also checks the module, so a switched-off part of the
--   app can't be used even by calling the server directly. Owners too.
--
-- Invoices: a bill typed by hand (description, quantity, price) with no
-- products or stock. It is stored as a normal sale whose lines have no
-- product, so khata, payments, cancelling, the dashboard and reports all
-- work with it unchanged. Its number is INV-0001, counted on its own.

-- ---------- Modules ----------

alter table public.subscriptions add column if not exists modules text[];

create table if not exists public.module_prices (
  key text primary key,
  name text not null,
  price numeric not null default 0 check (price >= 0),
  sort integer not null default 0
);
alter table public.module_prices enable row level security;
-- Read and changed only through the functions below.
revoke all on public.module_prices from anon, authenticated;

insert into public.module_prices (key, name, price, sort) values
  ('invoice',   'Bills (typed by hand)',   300, 1),
  ('sales',     'Shop sales (POS)',        700, 2),
  ('khata',     'Khata (udhaar)',          300, 3),
  ('stock',     'Stock',                   300, 4),
  ('purchases', 'Purchases and suppliers', 400, 5),
  ('expiry',    'Medicine batches and expiry', 300, 6),
  ('expenses',  'Expenses',                200, 7),
  ('reports',   'Reports and profit',      300, 8)
on conflict (key) do nothing;

alter table public.plan_presets add column if not exists modules text[];

-- True when the shop has this module (no list means every module).
create or replace function public.business_has_module(p_business_id uuid, p_module text)
 returns boolean
 language sql
 stable
 security definer
 set search_path to 'public'
as $function$
  select coalesce(
    (select s.modules is null or p_module = any(s.modules) from subscriptions s where s.business_id = p_business_id),
    true);
$function$;
revoke all on function public.business_has_module(uuid, text) from public, anon;
grant execute on function public.business_has_module(uuid, text) to authenticated;

-- Which module a permission feature belongs to. Features not listed here
-- (dashboard, team, settings, data) are part of every plan.
create or replace function public.module_allows(p_business_id uuid, p_feature text)
 returns boolean
 language sql
 stable
 security definer
 set search_path to 'public'
as $function$
  select m is null or case p_feature
      -- Khata keeps udhaar as orders, so a khata-only shop still reads them.
      when 'orders'    then m && array['sales', 'invoice', 'khata']
      when 'returns'   then 'sales' = any(m)
      when 'products'  then m && array['sales', 'stock', 'purchases']
      when 'inventory' then 'stock' = any(m)
      when 'purchases' then 'purchases' = any(m)
      when 'customers' then 'khata' = any(m)
      when 'expenses'  then 'expenses' = any(m)
      when 'reports'   then 'reports' = any(m)
      else true
    end
  from (select (select modules from subscriptions where business_id = p_business_id) as m) x;
$function$;
revoke all on function public.module_allows(uuid, text) from public, anon, authenticated;

create or replace function public.has_permission(p_business_id uuid, p_feature text, p_action text)
 returns boolean
 language sql
 stable
 security definer
 set search_path to 'public'
as $function$
  select exists (
    select 1 from business_members
    where business_id = p_business_id and user_id = auth.uid()
      and (role = 'Owner' or (permissions->p_feature->>p_action)::boolean is true)
  )
  and (p_action = 'view' or public.business_subscription_active(p_business_id))
  and public.module_allows(p_business_id, p_feature);
$function$;

-- Product sales need the sales module; a sale to a customer (udhaar or
-- not) needs khata. Bills use create_invoice instead.
do $patch$
declare
  v_def text := pg_get_functiondef('public.create_order(uuid,uuid,text,numeric,text,jsonb,numeric,text,text,boolean)'::regprocedure);
  v_from text := E'raise exception ''You do not have permission to create orders'';\n  end if;';
begin
  if position(v_from in v_def) = 0 then raise exception 'create_order pattern not found'; end if;
  v_def := replace(v_def, v_from, v_from || E'\n  if not business_has_module(v_business_id, ''sales'') then\n    raise exception ''MODULE_OFF: Shop sales are not part of your plan. Contact EZBZ to turn them on.'';\n  end if;\n  if p_customer_id is not null and not business_has_module(v_business_id, ''khata'') then\n    raise exception ''MODULE_OFF: Khata is not part of your plan, so sales can only be to walk-in customers.'';\n  end if;');
  execute v_def;
end;
$patch$;

-- Taking udhaar payments and opening balances are khata.
do $patch$
declare
  v_def text;
  v_from text := E'if v_business_id is null then raise exception ''Customer not found''; end if;';
  v_add text := E'\n  if not business_has_module(v_business_id, ''khata'') then\n    raise exception ''MODULE_OFF: Khata is not part of your plan. Contact EZBZ to turn it on.'';\n  end if;';
begin
  v_def := pg_get_functiondef('public.record_customer_payment(uuid,numeric,text,text)'::regprocedure);
  if position(v_from in v_def) = 0 then raise exception 'record_customer_payment pattern not found'; end if;
  execute replace(v_def, v_from, v_from || v_add);
  v_def := pg_get_functiondef('public.add_customer_opening_balance(uuid,numeric,text)'::regprocedure);
  if position(v_from in v_def) = 0 then raise exception 'add_customer_opening_balance pattern not found'; end if;
  execute replace(v_def, v_from, v_from || v_add);
end;
$patch$;

-- Expiry tracking can be switched on only with the expiry module.
create or replace function public.businesses_guard_expiry()
 returns trigger
 language plpgsql
 security definer
 set search_path to 'public'
as $function$
begin
  if new.track_expiry and not coalesce(old.track_expiry, false) and auth.uid() is not null
     and not business_has_module(new.id, 'expiry') then
    raise exception 'MODULE_OFF: Medicine batches and expiry are not part of your plan. Contact EZBZ to turn them on.';
  end if;
  return new;
end;
$function$;
revoke all on function public.businesses_guard_expiry() from public, anon, authenticated;
drop trigger if exists businesses_guard_expiry on public.businesses;
create trigger businesses_guard_expiry before update of track_expiry on public.businesses
  for each row execute function public.businesses_guard_expiry();

-- The module list with prices, for the app's "My plan" screen.
create or replace function public.get_module_catalog()
 returns table(key text, name text, price numeric, sort integer)
 language sql
 stable
 security definer
 set search_path to 'public'
as $function$
  select key, name, price, sort from module_prices order by sort;
$function$;
revoke all on function public.get_module_catalog() from public, anon;
grant execute on function public.get_module_catalog() to authenticated;

-- ---------- Admin ----------

create or replace function public.admin_list_module_prices()
 returns setof public.module_prices
 language plpgsql
 stable
 security definer
 set search_path to 'public'
as $function$
begin
  if not exists (select 1 from profiles where id = auth.uid() and is_platform_admin = true) then raise exception 'Not authorized'; end if;
  return query select * from module_prices order by sort;
end;
$function$;

create or replace function public.admin_save_module_price(p_key text, p_name text, p_price numeric)
 returns void
 language plpgsql
 security definer
 set search_path to 'public'
as $function$
begin
  if not exists (select 1 from profiles where id = auth.uid() and is_platform_admin = true) then raise exception 'Not authorized'; end if;
  if p_price is null or p_price < 0 then raise exception 'Price can''t be negative.'; end if;
  update module_prices set name = coalesce(nullif(trim(p_name), ''), name), price = p_price where key = p_key;
  if not found then raise exception 'Unknown module %', p_key; end if;
end;
$function$;

-- Every key must be a known module, and a list can't be empty.
create or replace function public.valid_module_list(p_modules text[])
 returns boolean
 language sql
 stable
 security definer
 set search_path to 'public'
as $function$
  select coalesce(array_length(p_modules, 1), 0) > 0
     and not exists (select 1 from unnest(p_modules) k where k not in (select key from module_prices));
$function$;
revoke all on function public.valid_module_list(text[]) from public, anon, authenticated;

drop function if exists public.admin_update_subscription(uuid, text, timestamptz, numeric, integer);
create or replace function public.admin_update_subscription(p_business_id uuid, p_status text, p_expiry_date timestamptz, p_amount numeric default null, p_max_users integer default null, p_modules text[] default null)
 returns void
 language plpgsql
 security definer
 set search_path to 'public'
as $function$
begin
  if not exists (select 1 from profiles where id = auth.uid() and is_platform_admin = true) then
    raise exception 'Not authorized';
  end if;
  if p_modules is not null and not valid_module_list(p_modules) then
    raise exception 'Choose at least one module.';
  end if;
  update subscriptions
  set status = p_status, expiry_date = p_expiry_date,
      amount = coalesce(p_amount, amount), max_users = coalesce(p_max_users, max_users),
      modules = coalesce(p_modules, modules),
      updated_at = now()
  where business_id = p_business_id;
end;
$function$;

drop function if exists public.admin_save_plan_preset(uuid, text, integer, numeric);
create or replace function public.admin_save_plan_preset(p_id uuid, p_name text, p_seats integer, p_price numeric, p_modules text[] default null)
 returns uuid
 language plpgsql
 security definer
 set search_path to 'public'
as $function$
declare v_id uuid;
begin
  if not exists (select 1 from profiles where id = auth.uid() and is_platform_admin = true) then raise exception 'Not authorized'; end if;
  if p_modules is not null and not valid_module_list(p_modules) then
    raise exception 'Choose at least one module.';
  end if;
  if p_id is null then
    insert into plan_presets (name, seats, price, modules) values (trim(p_name), p_seats, p_price, p_modules) returning id into v_id;
  else
    update plan_presets set name = trim(p_name), seats = p_seats, price = p_price, modules = p_modules where id = p_id returning id into v_id;
  end if;
  return v_id;
end;
$function$;

-- Starting packs; the admin can change or delete them.
insert into public.plan_presets (name, seats, price, modules)
select v.name, v.seats, v.price, v.modules
from (values
  ('Bills only',      1,  600, array['invoice', 'reports']),
  ('Khata only',      1,  300, array['khata']),
  ('Service',         2,  800, array['invoice', 'khata', 'expenses']),
  ('General store',   2, 2000, array['sales', 'khata', 'stock', 'purchases', 'expenses', 'reports']),
  ('Pharmacy',        3, 2500, array['sales', 'khata', 'stock', 'purchases', 'expiry', 'expenses', 'reports'])
) as v(name, seats, price, modules)
where not exists (select 1 from public.plan_presets p where p.name = v.name);

-- ---------- Invoices ----------

alter table public.businesses add column if not exists next_invoice_number integer not null default 1;
alter table public.orders add column if not exists bill_to text;
alter table public.order_items alter column product_id drop not null;
alter table public.order_items add column if not exists description text;
alter table public.order_items drop constraint if exists order_items_product_or_description;
alter table public.order_items add constraint order_items_product_or_description
  check (product_id is not null or nullif(trim(description), '') is not null);

-- These tables grant reading column by column, and the app reads some of
-- them with select *, so every new column must be readable or those reads
-- fail. None of them is secret.
grant select (modules) on public.subscriptions to authenticated;
grant select (next_invoice_number) on public.businesses to authenticated;
grant select (bill_to) on public.orders to authenticated;
grant select (description) on public.order_items to authenticated;

create or replace function public.create_invoice(
  p_business_id uuid,
  p_customer_id uuid,
  p_bill_to text,
  p_lines jsonb,
  p_discount_type text,
  p_discount_value numeric,
  p_amount_paid numeric,
  p_payment_method text,
  p_notes text,
  p_client_ref text default null)
 returns uuid
 language plpgsql
 security definer
 set search_path to 'public'
as $function$
declare
  v_business_id uuid := p_business_id;
  v_order_id uuid;
  v_seq integer;
  v_line jsonb;
  v_desc text;
  v_qty numeric;
  v_price numeric;
  v_subtotal numeric := 0;
  v_discount numeric := 0;
  v_discount_type text := coalesce(p_discount_type, 'flat');
  v_discount_value numeric := coalesce(p_discount_value, 0);
  v_total numeric;
  v_paid numeric;
  v_existing jsonb;
  v_is_owner boolean;
  v_sales jsonb;
  v_limit numeric;
  v_shop_default boolean := false;
begin
  if not has_permission(v_business_id, 'orders', 'add') then
    raise exception 'You do not have permission to create orders';
  end if;
  if not business_has_module(v_business_id, 'invoice') then
    raise exception 'MODULE_OFF: Bills are not part of your plan. Contact EZBZ to turn them on.';
  end if;
  if p_client_ref is not null then
    select result into v_existing from client_operations where business_id = v_business_id and client_ref = p_client_ref;
    if v_existing is not null then
      return (v_existing->>'order_id')::uuid;
    end if;
  end if;
  if p_customer_id is not null then
    if not business_has_module(v_business_id, 'khata') then
      raise exception 'MODULE_OFF: Khata is not part of your plan. Type the customer''s name instead.';
    end if;
    if not exists (select 1 from customers where id = p_customer_id and business_id = v_business_id) then
      raise exception 'Invalid customer';
    end if;
  end if;
  if p_lines is null or jsonb_typeof(p_lines) <> 'array' or jsonb_array_length(p_lines) = 0 then
    raise exception 'INVOICE_EMPTY: Add at least one line to the bill.';
  end if;
  if jsonb_array_length(p_lines) > 200 then
    raise exception 'INVOICE_TOO_LONG: A bill can have at most 200 lines.';
  end if;
  for v_line in select * from jsonb_array_elements(p_lines) loop
    v_desc := trim(coalesce(v_line->>'description', ''));
    v_qty := (v_line->>'quantity')::numeric;
    v_price := (v_line->>'unit_price')::numeric;
    if v_desc = '' then
      raise exception 'INVOICE_NO_NAME: Every line needs a name.';
    end if;
    if length(v_desc) > 200 then
      raise exception 'INVOICE_NAME_LONG: A line name can be at most 200 letters.';
    end if;
    if v_qty is null or v_qty <= 0 then
      raise exception 'INVOICE_BAD_QUANTITY: The quantity of % must be more than 0.', v_desc;
    end if;
    if v_price is null or v_price < 0 then
      raise exception 'INVOICE_BAD_PRICE: The price of % can''t be less than 0.', v_desc;
    end if;
    v_subtotal := v_subtotal + round(v_qty * v_price, 2);
  end loop;
  if v_subtotal <= 0 then
    raise exception 'INVOICE_ZERO: The bill total must be more than 0.';
  end if;

  v_is_owner := is_business_owner(v_business_id);
  select coalesce(permissions->'sales', '{}'::jsonb) into v_sales
  from business_members where business_id = v_business_id and user_id = auth.uid();
  select coalesce(b.default_discount_value > 0 and b.default_discount_type = v_discount_type and v_discount_value <= b.default_discount_value, false)
    into v_shop_default from businesses b where b.id = v_business_id;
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
      if not v_is_owner and not v_shop_default then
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
      if not v_is_owner and not v_shop_default then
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
  v_paid := round(coalesce(p_amount_paid, v_total), 2);
  if v_paid < 0 then
    raise exception 'SALE_BAD_PAYMENT: The amount paid can''t be less than 0.';
  end if;
  if v_paid > v_total then
    raise exception 'SALE_OVERPAID: The amount paid is more than the bill total.';
  end if;
  if p_customer_id is null and v_paid < v_total then
    raise exception 'INVOICE_UNPAID_WALKIN: Choose a customer from the khata to leave money unpaid.';
  end if;

  update businesses set next_invoice_number = next_invoice_number + 1
  where id = v_business_id
  returning next_invoice_number - 1 into v_seq;

  insert into orders (business_id, customer_id, order_number, status, subtotal, discount_type, discount_value, discount,
                      total, notes, amount_paid, payment_method, bill_to)
  values (v_business_id, p_customer_id, 'INV-' || lpad(v_seq::text, 4, '0'), 'completed', v_subtotal, v_discount_type,
          v_discount_value, v_discount, v_total, nullif(trim(p_notes), ''), v_paid, coalesce(p_payment_method, 'cash'),
          case when p_customer_id is null then nullif(trim(p_bill_to), '') end)
  returning id into v_order_id;

  if v_paid > 0 then
    insert into order_payments (business_id, order_id, customer_id, amount, payment_method, received_by)
    values (v_business_id, v_order_id, p_customer_id, v_paid, coalesce(p_payment_method, 'cash'), auth.uid());
  end if;

  for v_line in select * from jsonb_array_elements(p_lines) loop
    v_qty := (v_line->>'quantity')::numeric;
    v_price := (v_line->>'unit_price')::numeric;
    insert into order_items (order_id, product_id, description, quantity, unit_price, unit_cost, subtotal)
    values (v_order_id, null, trim(v_line->>'description'), v_qty, v_price, 0, round(v_qty * v_price, 2));
  end loop;

  if p_customer_id is not null and v_paid < v_total then
    perform apply_customer_advance(v_order_id);
  end if;
  if p_client_ref is not null then
    insert into client_operations (business_id, client_ref, kind, result)
    values (v_business_id, p_client_ref, 'order', jsonb_build_object('order_id', v_order_id));
  end if;
  return v_order_id;
end;
$function$;
revoke all on function public.create_invoice(uuid, uuid, text, jsonb, text, numeric, numeric, text, text, text) from public, anon;
grant execute on function public.create_invoice(uuid, uuid, text, jsonb, text, numeric, numeric, text, text, text) to authenticated;
