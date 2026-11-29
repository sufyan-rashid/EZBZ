-- Offline sales, returns and payments are retried until the device hears a
-- success. If a retry reaches the server after an earlier attempt already
-- succeeded (its response was lost), it must not create a second sale.
-- Each queued item carries a client_ref; the first success is remembered
-- here and later attempts with the same ref return that result unchanged.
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

drop function public.create_order(uuid, uuid, text, numeric, text, jsonb, numeric, text);
create function public.create_order(p_business_id uuid, p_customer_id uuid, p_discount_type text, p_discount_value numeric, p_notes text, p_items jsonb, p_amount_paid numeric default null::numeric, p_payment_method text default 'cash'::text, p_client_ref text default null)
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
  v_total numeric;
  v_amount_paid numeric;
  v_item jsonb;
  v_product record;
  v_unit_price numeric;
  v_line_subtotal numeric;
  v_existing jsonb;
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

  if p_customer_id is not null and not exists (select 1 from customers where id = p_customer_id and business_id = v_business_id) then
    raise exception 'Invalid customer';
  end if;

  for v_item in select * from jsonb_array_elements(p_items) loop
    if not exists (select 1 from products where id = (v_item->>'product_id')::uuid and business_id = v_business_id) then
      raise exception 'Invalid product in order';
    end if;
  end loop;

  update businesses set next_order_number = next_order_number + 1
  where id = v_business_id
  returning next_order_number - 1 into v_next_seq;
  v_order_number := 'ORD-' || lpad(v_next_seq::text, 4, '0');

  for v_item in select * from jsonb_array_elements(p_items) loop
    select selling_price into v_product from products where id = (v_item->>'product_id')::uuid;
    v_unit_price := coalesce((v_item->>'unit_price_override')::numeric, v_product.selling_price);
    v_subtotal := v_subtotal + round(v_unit_price * (v_item->>'quantity')::numeric, 2);
  end loop;

  if p_discount_type = 'percentage' then
    v_discount := round(v_subtotal * (p_discount_value / 100), 2);
  else
    v_discount := p_discount_value;
  end if;

  v_total := greatest(v_subtotal - v_discount, 0);
  v_amount_paid := round(coalesce(p_amount_paid, v_total), 2);

  if p_customer_id is null and v_amount_paid < v_total then
    raise exception 'Walk-in orders must be paid in full';
  end if;

  insert into orders (business_id, customer_id, order_number, status, subtotal, discount_type, discount_value, discount, total, notes, amount_paid, payment_method)
  values (v_business_id, p_customer_id, v_order_number, 'completed', v_subtotal, p_discount_type, p_discount_value, v_discount, v_total, p_notes, v_amount_paid, coalesce(p_payment_method, 'cash'))
  returning id into v_order_id;

  if v_amount_paid > 0 then
    insert into order_payments (business_id, order_id, customer_id, amount, payment_method, received_by)
    values (v_business_id, v_order_id, p_customer_id, v_amount_paid, coalesce(p_payment_method, 'cash'), auth.uid());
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

drop function public.create_return(uuid, uuid, jsonb, text, numeric, text, boolean, text);
create function public.create_return(p_business_id uuid, p_customer_id uuid, p_items jsonb, p_deduction_type text, p_deduction_value numeric, p_notes text, p_dry_run boolean default false, p_refund_method text default 'cash'::text, p_client_ref text default null)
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
      credit_applied = v_credit, cash_refunded = v_cash_refund, refund_method = v_refund_method
    where id = v_return_id;
  end if;

  v_result := jsonb_build_object('return_id', v_return_id, 'return_number', v_return_number, 'items', v_line_items,
    'gross_amount', v_gross, 'deduction_amount', v_deduction, 'net_amount', v_net,
    'customer_due', v_customer_due, 'credit_applied', v_credit, 'cash_refund', v_cash_refund);

  if p_client_ref is not null and not p_dry_run then
    insert into client_operations (business_id, client_ref, kind, result)
    values (v_business_id, p_client_ref, 'return', v_result);
  end if;

  return v_result;
end;
$function$;

drop function public.record_customer_payment(uuid, numeric, text);
create function public.record_customer_payment(p_customer_id uuid, p_amount numeric, p_payment_method text default 'cash'::text, p_client_ref text default null)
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
$function$;

revoke execute on function public.create_order(uuid, uuid, text, numeric, text, jsonb, numeric, text, text) from public, anon;
revoke execute on function public.create_return(uuid, uuid, jsonb, text, numeric, text, boolean, text, text) from public, anon;
revoke execute on function public.record_customer_payment(uuid, numeric, text, text) from public, anon;
grant execute on function public.create_order(uuid, uuid, text, numeric, text, jsonb, numeric, text, text) to authenticated;
grant execute on function public.create_return(uuid, uuid, jsonb, text, numeric, text, boolean, text, text) to authenticated;
grant execute on function public.record_customer_payment(uuid, numeric, text, text) to authenticated;
