-- Modules that are used on their own must still work end to end.

-- A shop without the stock module never keeps stock up to date, so stock
-- can't stop its sales. Stock is still counted down, so turning the module
-- on later starts from a stock count.
do $patch$
declare
  v_def text := pg_get_functiondef('public.create_order(uuid,uuid,text,numeric,text,jsonb,numeric,text,text,boolean)'::regprocedure);
  v_from text := 'if not p_allow_negative_stock and v_product.stock_quantity < v_qty then';
begin
  if position(v_from in v_def) = 0 then raise exception 'create_order stock pattern not found'; end if;
  execute replace(v_def, v_from,
    'if not p_allow_negative_stock and business_has_module(v_business_id, ''stock'') and v_product.stock_quantity < v_qty then');
end;
$patch$;

-- Medicine batches are batches of stock, so expiry needs the stock module.
create or replace function public.valid_module_list(p_modules text[])
 returns boolean
 language sql
 stable
 security definer
 set search_path to 'public'
as $function$
  select coalesce(array_length(p_modules, 1), 0) > 0
     and not exists (select 1 from unnest(p_modules) k where k not in (select key from module_prices))
     and (not 'expiry' = any(p_modules) or 'stock' = any(p_modules));
$function$;
revoke all on function public.valid_module_list(text[]) from public, anon, authenticated;

do $patch$
declare
  v_from text := 'raise exception ''Choose at least one module.'';';
  v_to text := 'raise exception ''Choose at least one module. Medicine batches and expiry also need Stock.'';';
  v_def text;
begin
  v_def := pg_get_functiondef('public.admin_update_subscription(uuid,text,timestamptz,numeric,integer,text[])'::regprocedure);
  if position(v_from in v_def) = 0 then raise exception 'admin_update_subscription pattern not found'; end if;
  execute replace(v_def, v_from, v_to);
  v_def := pg_get_functiondef('public.admin_save_plan_preset(uuid,text,integer,numeric,text[])'::regprocedure);
  if position(v_from in v_def) = 0 then raise exception 'admin_save_plan_preset pattern not found'; end if;
  execute replace(v_def, v_from, v_to);
end;
$patch$;

-- Removing an udhaar entry typed on the khata hands no money back: what was
-- paid against it moves to the customer's advance (same date and method) and
-- pays off their other udhaar. Cancelling a sale still refunds as before.
do $patch$
declare
  v_def text := pg_get_functiondef('public.app_cancel_order(uuid,text)'::regprocedure);
  v_decl text := E'  v_item record;\nbegin';
  v_after text := E'if v_business_id is null then raise exception ''Order not found''; end if;';
  v_refund text := E'  insert into refunds (business_id, order_id, customer_id, amount, payment_method, reason, refunded_by)';
begin
  if position(v_decl in v_def) = 0 or position(v_after in v_def) = 0 or position(v_refund in v_def) = 0 then
    raise exception 'app_cancel_order pattern not found';
  end if;
  v_def := replace(v_def, v_decl, E'  v_item record;\n  v_kind text;\n  v_customer uuid;\n  v_open record;\nbegin');
  v_def := replace(v_def, v_after, v_after || E'\n  select kind, customer_id into v_kind, v_customer from orders where id = p_order_id;');
  v_def := replace(v_def, v_refund, E'  if v_kind = ''opening_balance'' and v_customer is not null then
    insert into customer_payments (business_id, customer_id, amount, payment_method, notes, created_at, created_by)
    select business_id, customer_id, amount, coalesce(payment_method, ''cash''), ''From removed udhaar'', received_at, received_by
    from order_payments where order_id = p_order_id and amount > 0;
    delete from order_payments where order_id = p_order_id;
    update orders set status = ''cancelled'', amount_paid = 0, updated_at = now() where id = p_order_id;
    for v_open in
      select id from orders
      where customer_id = v_customer and status = ''completed'' and total - amount_paid - credited_amount > 0
      order by created_at
    loop
      perform apply_customer_advance(v_open.id);
    end loop;
    return;
  end if;
' || v_refund);
  execute v_def;
end;
$patch$;

-- Udhaar can be written offline: the app sends its own id (client_ref) so a
-- retried sync returns the first entry instead of adding the udhaar twice.
-- Old apps call it with two or three arguments and still work.
drop function if exists public.add_customer_opening_balance(uuid, numeric, text);
create or replace function public.add_customer_opening_balance(
  p_customer_id uuid, p_amount numeric, p_note text default null, p_client_ref text default null)
 returns uuid
 language plpgsql
 security definer
 set search_path to 'public'
as $function$
declare
  v_business_id uuid;
  v_order_id uuid;
  v_n integer;
  v_existing jsonb;
begin
  select business_id into v_business_id from customers where id = p_customer_id;
  if v_business_id is null then raise exception 'Customer not found'; end if;
  if not business_has_module(v_business_id, 'khata') then
    raise exception 'MODULE_OFF: Khata is not part of your plan. Contact EZBZ to turn it on.';
  end if;
  if not (is_business_owner(v_business_id) or has_permission(v_business_id, 'customers', 'edit')) then
    raise exception 'You do not have permission to change this customer''s khata';
  end if;
  if p_client_ref is not null then
    select result into v_existing from client_operations where business_id = v_business_id and client_ref = p_client_ref;
    if v_existing is not null then return (v_existing->>'order_id')::uuid; end if;
  end if;
  if p_amount is null or p_amount <= 0 then raise exception 'OPENING_BAD_AMOUNT: Enter an amount more than 0.'; end if;
  select count(*) + 1 into v_n from orders where business_id = v_business_id and kind = 'opening_balance';
  insert into orders (business_id, customer_id, order_number, status, kind, subtotal, total, amount_paid, payment_method, notes)
  values (v_business_id, p_customer_id, 'OB-' || lpad(v_n::text, 3, '0') || '-' || substr(gen_random_uuid()::text, 1, 4),
          'completed', 'opening_balance', round(p_amount, 2), round(p_amount, 2), 0, 'cash',
          left(coalesce(nullif(trim(p_note), ''), 'Old udhaar'), 200))
  returning id into v_order_id;
  perform apply_customer_advance(v_order_id);
  if p_client_ref is not null then
    insert into client_operations (business_id, client_ref, kind, result)
    values (v_business_id, p_client_ref, 'udhaar', jsonb_build_object('order_id', v_order_id));
  end if;
  return v_order_id;
end;
$function$;
revoke all on function public.add_customer_opening_balance(uuid, numeric, text, text) from public, anon;
grant execute on function public.add_customer_opening_balance(uuid, numeric, text, text) to authenticated;
