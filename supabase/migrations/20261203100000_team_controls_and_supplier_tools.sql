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
