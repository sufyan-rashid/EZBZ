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
