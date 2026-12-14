-- 1. A shop-wide default discount, put on every new sale.
-- 2. Medicine batches with expiry dates, and an alert some days before.
--
-- Batches only record what came in (batch number, expiry, quantity). How much
-- of each is left is worked out from the product's stock: the batch that
-- expires first is taken to be sold first. So sales, returns, stock counts
-- and older app versions need no change and the numbers can't drift apart.

alter table public.businesses
  add column if not exists default_discount_type text not null default 'percentage',
  add column if not exists default_discount_value numeric not null default 0,
  add column if not exists track_expiry boolean not null default false,
  add column if not exists expiry_alert_days integer not null default 180;

alter table public.businesses drop constraint if exists businesses_default_discount_check;
alter table public.businesses add constraint businesses_default_discount_check check (
  default_discount_type in ('flat', 'percentage')
  and default_discount_value >= 0
  and (default_discount_type = 'flat' or default_discount_value <= 100)
);
alter table public.businesses drop constraint if exists businesses_expiry_alert_days_check;
alter table public.businesses add constraint businesses_expiry_alert_days_check check (expiry_alert_days between 1 and 1095);

create table if not exists public.product_batches (
  id uuid primary key default gen_random_uuid(),
  business_id uuid not null references public.businesses(id) on delete cascade,
  product_id uuid not null references public.products(id) on delete cascade,
  batch_no text,
  expiry_date date not null,
  quantity numeric not null check (quantity > 0),
  purchase_id uuid references public.purchases(id) on delete set null,
  created_at timestamptz not null default now(),
  created_by uuid references auth.users(id) on delete set null
);
create index if not exists product_batches_product_idx on public.product_batches (product_id, expiry_date);
create index if not exists product_batches_business_idx on public.product_batches (business_id, expiry_date);

alter table public.product_batches enable row level security;
drop policy if exists product_batches_select on public.product_batches;
create policy product_batches_select on public.product_batches
  for select using (business_id in (select business_id from business_members where user_id = auth.uid()));
revoke insert, update, delete on public.product_batches from anon, authenticated;

-- Every batch with what is left of it.
create or replace function public.get_batch_stock(p_business_id uuid, p_product_id uuid default null)
 returns table (
   id uuid, product_id uuid, product_name text, unit_type text, unit text, pack_size numeric,
   batch_no text, expiry_date date, quantity numeric, remaining numeric
 )
 language sql
 stable
 security invoker
 set search_path to 'public'
as $function$
  select b.id, b.product_id, p.name, p.unit_type, p.unit, p.pack_size, b.batch_no, b.expiry_date, b.quantity,
         greatest(0, least(b.quantity,
           greatest(p.stock_quantity, 0) - (sum(b.quantity) over w - b.quantity))) as remaining
  from product_batches b
  join products p on p.id = b.product_id
  where b.business_id = p_business_id
    and p.is_active
    and (p_product_id is null or b.product_id = p_product_id)
  window w as (partition by b.product_id order by b.expiry_date desc, b.created_at desc, b.id
               rows between unbounded preceding and current row)
  order by b.expiry_date, p.name;
$function$;
revoke execute on function public.get_batch_stock(uuid, uuid) from public, anon;
grant execute on function public.get_batch_stock(uuid, uuid) to authenticated;

-- Checks shared by adding and changing a batch.
create or replace function public.check_batch_input(p_product products, p_expiry date, p_quantity numeric)
 returns void
 language plpgsql
 immutable
 set search_path to 'public'
as $function$
begin
  if p_expiry is null then raise exception 'BATCH_NO_EXPIRY: Enter the expiry date.'; end if;
  if p_quantity is null or p_quantity <= 0 then raise exception 'BATCH_BAD_QUANTITY: The quantity must be more than 0.'; end if;
  if p_product.unit_type in ('each', 'pack') and p_quantity <> trunc(p_quantity) then
    raise exception 'BATCH_BAD_QUANTITY: % is counted in whole pieces.', p_product.name;
  end if;
end;
$function$;
revoke execute on function public.check_batch_input(products, date, numeric) from public, anon, authenticated;

-- Records a batch of stock already in the shop (stock itself is not changed).
create or replace function public.add_product_batch(p_product_id uuid, p_expiry date, p_quantity numeric, p_batch_no text default null)
 returns uuid
 language plpgsql
 security definer
 set search_path to 'public'
as $function$
declare
  v_product products;
  v_id uuid;
begin
  select * into v_product from products where id = p_product_id and is_active;
  if v_product.id is null then raise exception 'Product not found'; end if;
  if not has_permission(v_product.business_id, 'products', 'edit') then
    raise exception 'You do not have permission to change products';
  end if;
  perform check_batch_input(v_product, p_expiry, p_quantity);
  insert into product_batches (business_id, product_id, batch_no, expiry_date, quantity, created_by)
  values (v_product.business_id, p_product_id, nullif(trim(p_batch_no), ''), p_expiry, p_quantity, auth.uid())
  returning id into v_id;
  return v_id;
end;
$function$;
revoke execute on function public.add_product_batch(uuid, date, numeric, text) from public, anon;
grant execute on function public.add_product_batch(uuid, date, numeric, text) to authenticated;

create or replace function public.update_product_batch(p_id uuid, p_expiry date, p_quantity numeric, p_batch_no text default null)
 returns void
 language plpgsql
 security definer
 set search_path to 'public'
as $function$
declare
  v_product products;
begin
  select p.* into v_product from product_batches b join products p on p.id = b.product_id where b.id = p_id;
  if v_product.id is null then raise exception 'Batch not found'; end if;
  if not has_permission(v_product.business_id, 'products', 'edit') then
    raise exception 'You do not have permission to change products';
  end if;
  perform check_batch_input(v_product, p_expiry, p_quantity);
  update product_batches set expiry_date = p_expiry, quantity = p_quantity, batch_no = nullif(trim(p_batch_no), '')
  where id = p_id;
end;
$function$;
revoke execute on function public.update_product_batch(uuid, date, numeric, text) from public, anon;
grant execute on function public.update_product_batch(uuid, date, numeric, text) to authenticated;

create or replace function public.remove_product_batch(p_id uuid)
 returns void
 language plpgsql
 security definer
 set search_path to 'public'
as $function$
declare
  v_business_id uuid;
begin
  select business_id into v_business_id from product_batches where id = p_id;
  if v_business_id is null then return; end if;
  if not has_permission(v_business_id, 'products', 'edit') then
    raise exception 'You do not have permission to change products';
  end if;
  delete from product_batches where id = p_id;
end;
$function$;
revoke execute on function public.remove_product_batch(uuid) from public, anon;
grant execute on function public.remove_product_batch(uuid) to authenticated;

-- create_purchase: an item may carry batch_no and expiry_date (YYYY-MM-DD);
-- a batch is then recorded for everything received on that line. Older apps
-- don't send them and nothing changes for them.
-- create_order: the shop's own default discount (or less of the same kind)
-- is allowed for every member, even one who may not give discounts.
do $patch$
declare
  d text;
  n text;
begin
  d := pg_get_functiondef('public.create_purchase(uuid,uuid,jsonb,numeric,text,text,jsonb,text,numeric)'::regprocedure);
  if position('product_batches' in d) = 0 then
    n := replace(d,
      $a$'list_cost', v_cost, 'net', v_net, 'line_discount', v_line_discount);$a$,
      $b$'list_cost', v_cost, 'net', v_net, 'line_discount', v_line_discount, 'batch_no', nullif(trim(v_item->>'batch_no'), ''), 'expiry_date', nullif(trim(v_item->>'expiry_date'), ''));$b$);
    if n = d then raise exception 'create_purchase: item pattern not found'; end if;
    d := n;
    n := replace(d,
      $a$'Purchase ' || v_number, 'purchase', v_purchase_id, auth.uid(), v_unit_cost);$a$,
      $b$'Purchase ' || v_number, 'purchase', v_purchase_id, auth.uid(), v_unit_cost); if v_item->>'expiry_date' is not null then insert into product_batches (business_id, product_id, batch_no, expiry_date, quantity, purchase_id, created_by) values (p_business_id, v_product_id, v_item->>'batch_no', (v_item->>'expiry_date')::date, v_received, v_purchase_id, auth.uid()); end if;$b$);
    if n = d then raise exception 'create_purchase: stock pattern not found'; end if;
    execute n;
  end if;

  d := pg_get_functiondef('public.create_order(uuid,uuid,text,numeric,text,jsonb,numeric,text,text,boolean)'::regprocedure);
  if position('v_shop_default' in d) = 0 then
    n := replace(d, $a$  v_limit numeric;$a$, $b$  v_limit numeric;
  v_shop_default boolean := false;$b$);
    if n = d then raise exception 'create_order: declare pattern not found'; end if;
    d := n;
    n := replace(d,
      $a$if v_discount_type not in ('flat', 'percentage') then$a$,
      $b$select coalesce(b.default_discount_value > 0 and b.default_discount_type = v_discount_type and v_discount_value <= b.default_discount_value, false) into v_shop_default from businesses b where b.id = v_business_id;
  if v_discount_type not in ('flat', 'percentage') then$b$);
    if n = d then raise exception 'create_order: discount pattern not found'; end if;
    d := n;
    n := regexp_replace(d, $a$if not v_is_owner then(\s+if \(v_sales->>'discount_)$a$,
      $b$if not v_is_owner and not v_shop_default then\1$b$, 'g');
    if (length(n) - length(d)) <> 2 * length(' and not v_shop_default') then
      raise exception 'create_order: expected 2 discount checks';
    end if;
    execute n;
  end if;
end
$patch$;
