-- Returns without a receipt: lines that match no earlier sale need the
-- member's "sales.return_no_receipt" permission (owners always may), are
-- refunded at most "sales.return_no_receipt_percent" of the current price, and
-- in total at most "sales.return_no_receipt_max" rupees per return. Each return
-- records how much of it had no receipt, so the owner can review them.

alter table public.returns add column if not exists no_receipt_amount numeric(12,2) not null default 0;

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


