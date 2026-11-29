-- Stock written off as damaged, expired or lost is now a "loss" with its
-- value (quantity x average cost at the time) counted against profit.
alter table public.inventory_transactions add column unit_cost numeric(12,4);

create or replace function public.adjust_stock(p_product_id uuid, p_quantity_change numeric, p_reason text, p_total_cost numeric default null::numeric)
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
$function$;

create or replace function public.get_report(p_business_id uuid, p_start_date date, p_end_date date)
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
    'total_sales', v_revenue, 'order_count', v_order_count, 'avg_order_value', v_avg_order,
    'revenue', v_revenue, 'cogs', v_cogs, 'gross_profit', v_gross_profit,
    'expenses', v_expenses, 'stock_loss', v_stock_loss, 'stock_loss_items', v_stock_loss_items,
    'net_profit', v_net_profit,
    'top_products', v_top_products, 'expense_categories', v_expense_categories, 'payment_breakdown', v_payment_breakdown
  );
  return v_result;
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
$function$;
