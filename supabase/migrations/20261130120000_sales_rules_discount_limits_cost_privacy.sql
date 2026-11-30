-- Sales rules, per-member discount/price limits, cost price privacy,
-- protected customer deletes and consistent report totals.

-- ===== Owner check =====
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

-- ===== Who may see cost prices =====
-- Owners, and members who edit products, adjust stock or read reports.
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

-- ===== Customers who still owe money can't be deleted =====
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

drop trigger if exists trg_prevent_delete_customer_with_balance on public.customers;
create trigger trg_prevent_delete_customer_with_balance
  before delete on public.customers
  for each row execute function public.prevent_delete_customer_with_balance();

-- ===== create_order with sales rules =====
-- * at least one item, quantities above 0, whole numbers for piece and pack items
-- * an item price different from the product's (pack pricing aside) needs the
--   "sales.price" permission and must stay above 0
-- * discounts within 0..subtotal (0..100%), and within the member's own limits
--   (sales.discount_flat / discount_flat_max, sales.discount_percent / discount_percent_max)
-- * amount paid from 0 up to the order total plus the customer's earlier udhaar;
--   anything above the total settles the oldest unpaid orders first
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

-- ===== Reports: show gross sales and returns separately, like the dashboard =====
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
  v_stock_loss numeric := 0; v_stock_loss_items jsonb;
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
    'total_sales', v_revenue, 'gross_sales', v_total_sales, 'returns', v_returns_revenue, 'order_count', v_order_count, 'avg_order_value', v_avg_order,
    'revenue', v_revenue, 'cogs', v_cogs, 'gross_profit', v_gross_profit,
    'expenses', v_expenses, 'stock_loss', v_stock_loss, 'stock_loss_items', v_stock_loss_items,
    'net_profit', v_net_profit,
    'top_products', v_top_products, 'expense_categories', v_expense_categories, 'payment_breakdown', v_payment_breakdown
  );
  return v_result;
end;
$function$
;

