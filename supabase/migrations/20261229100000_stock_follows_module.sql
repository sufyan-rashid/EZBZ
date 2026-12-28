-- Stock moves only for shops that have the Stock module.
--
-- A shop that sells (or buys) without Stock used to have its product stock
-- counted down anyway, out of sight, so it went below zero; turning Stock on
-- later showed nonsense counts. Now:
--   create_order            takes stock out only with Stock
--   create_purchase         puts stock in only with Stock (cost price = this
--                           purchase's cost when stock isn't counted)
--   create_purchase_return  takes stock out only with Stock
--   app_cancel_order        puts back exactly what that sale took out
--   cancel_purchase         takes out exactly what that purchase put in
--   create_return           puts back what the matched sale took out; a
--                           return without a receipt follows the module
-- So turning Stock on or off between a sale and its cancel or return never
-- leaves the count wrong. Returned quantities now come from
-- order_items.returned_quantity as well, since a return without Stock
-- leaves no stock row.
--
-- Each change replaces an exact piece of the current function and stops the
-- migration if that piece is not there exactly once.

create or replace function pg_temp.swap(p_src text, p_old text, p_new text)
returns text language plpgsql as $$
declare n int := (length(p_src) - length(replace(p_src, p_old, ''))) / greatest(length(p_old), 1);
begin
  if n <> 1 then
    raise exception 'stock_follows_module: expected 1 match, found % for: %', n, left(p_old, 80);
  end if;
  return replace(p_src, p_old, p_new);
end $$;

do $migration$
declare d text;
begin
  -- create_order ------------------------------------------------------------
  d := pg_get_functiondef('public.create_order(uuid,uuid,text,numeric,text,jsonb,numeric,text,text,boolean)'::regprocedure);
  d := pg_temp.swap(d, 'v_shop_default boolean := false;',
    'v_shop_default boolean := false;
  v_track boolean := business_has_module(p_business_id, ''stock'');');
  d := pg_temp.swap(d, 'if not p_allow_negative_stock and business_has_module(v_business_id, ''stock'') and',
    'if not p_allow_negative_stock and v_track and');
  d := pg_temp.swap(d, 'update products set stock_quantity = stock_quantity - v_qty where id = (v_item->>''product_id'')::uuid;',
    'if v_track then
    update products set stock_quantity = stock_quantity - v_qty where id = (v_item->>''product_id'')::uuid;');
  d := pg_temp.swap(d, '''Order sale'', ''order'', v_order_id, auth.uid());',
    '''Order sale'', ''order'', v_order_id, auth.uid());
    end if;');
  execute d;

  -- app_cancel_order --------------------------------------------------------
  d := pg_get_functiondef('public.app_cancel_order(uuid,text)'::regprocedure);
  d := pg_temp.swap(d, 'for v_item in select oi.product_id, oi.quantity from order_items oi where oi.order_id = p_order_id loop',
    'for v_item in
    select it.product_id, -sum(it.quantity) as quantity from inventory_transactions it
    where it.reference_type = ''order'' and it.reference_id = p_order_id and it.type = ''sale''
    group by it.product_id having -sum(it.quantity) > 0
  loop');
  execute d;

  -- create_return -----------------------------------------------------------
  d := pg_get_functiondef('public.create_return(uuid,uuid,jsonb,text,numeric,text,boolean,text,text)'::regprocedure);
  d := pg_temp.swap(d, 'v_no_receipt_max numeric;',
    'v_no_receipt_max numeric;
  v_track boolean := business_has_module(p_business_id, ''stock'');
  v_restock boolean;');
  d := pg_temp.swap(d, 'and (oi.quantity - coalesce(ret.returned_qty, 0)) >= v_quantity',
    'and (oi.quantity - greatest(coalesce(ret.returned_qty, 0), oi.returned_quantity)) >= v_quantity');
  d := pg_temp.swap(d, 'select stock_quantity into v_current_stock from products where id = v_product_id for update;',
    'v_restock := case
        when v_matched_order_item_id is null then v_track
        else exists (
          select 1 from inventory_transactions it join order_items oi2 on oi2.order_id = it.reference_id
          where oi2.id = v_matched_order_item_id and it.reference_type = ''order'' and it.type = ''sale''
            and it.product_id = v_product_id)
      end;
      if v_restock then
      select stock_quantity into v_current_stock from products where id = v_product_id for update;');
  d := pg_temp.swap(d, '''Damaged (returned)'', ''return'', v_return_id, auth.uid(), coalesce(v_unit_cost, 0));',
    '''Damaged (returned)'', ''return'', v_return_id, auth.uid(), coalesce(v_unit_cost, 0));
      end if;');
  execute d;

  -- create_purchase ---------------------------------------------------------
  d := pg_get_functiondef('public.create_purchase(uuid,uuid,jsonb,numeric,text,text,jsonb,text,numeric)'::regprocedure);
  d := pg_temp.swap(d, 'v_is_owner boolean;',
    'v_is_owner boolean;
  v_track boolean := business_has_module(p_business_id, ''stock'');');
  d := pg_temp.swap(d, 'when v_product.stock_quantity > 0 then',
    'when v_track and v_product.stock_quantity > 0 then');
  d := pg_temp.swap(d, 'update products set stock_quantity = stock_quantity + v_received, cost_price = v_new_cost',
    'update products set stock_quantity = stock_quantity + case when v_track then v_received else 0 end, cost_price = v_new_cost');
  d := pg_temp.swap(d, 'insert into inventory_transactions',
    'if v_track then
    insert into inventory_transactions');
  d := pg_temp.swap(d, '(v_item->>''expiry_date'')::date, v_received, v_purchase_id, auth.uid()); end if;',
    '(v_item->>''expiry_date'')::date, v_received, v_purchase_id, auth.uid()); end if;
    end if;');
  execute d;

  -- cancel_purchase ---------------------------------------------------------
  d := pg_get_functiondef('public.cancel_purchase(uuid,boolean)'::regprocedure);
  d := pg_temp.swap(d, 'for v_item in select pi.product_id, pi.quantity, pi.subtotal from purchase_items pi where pi.purchase_id = p_purchase_id loop',
    'for v_item in
    select pi.product_id, pi.quantity, pi.subtotal from purchase_items pi
    where pi.purchase_id = p_purchase_id
      and exists (select 1 from inventory_transactions it
                  where it.reference_type = ''purchase'' and it.reference_id = p_purchase_id
                    and it.type = ''purchase'' and it.product_id = pi.product_id)
  loop');
  execute d;

  -- create_purchase_return --------------------------------------------------
  d := pg_get_functiondef('public.create_purchase_return(uuid,uuid,jsonb,text)'::regprocedure);
  d := pg_temp.swap(d, 'v_batch_left numeric;',
    'v_batch_left numeric;
  v_track boolean := business_has_module(p_business_id, ''stock'');');
  d := pg_temp.swap(d, 'if v_prod.stock_quantity < v_qty then',
    'if v_track and v_prod.stock_quantity < v_qty then');
  d := pg_temp.swap(d, 'v_batch_id := nullif(v_item->>''batch_id'', '''')::uuid;',
    'v_batch_id := case when v_track then nullif(v_item->>''batch_id'', '''')::uuid end;');
  d := pg_temp.swap(d, 'stock_quantity = stock_quantity - v_qty,',
    'stock_quantity = stock_quantity - case when v_track then v_qty else 0 end,');
  d := pg_temp.swap(d, 'cost_price = case when v_prod.stock_quantity - v_qty > 0',
    'cost_price = case when v_track and v_prod.stock_quantity - v_qty > 0');
  d := pg_temp.swap(d, 'insert into inventory_transactions',
    'if v_track then
    insert into inventory_transactions');
  d := pg_temp.swap(d, '''Returned to supplier'', ''purchase_return'', v_return_id, auth.uid(), v_cost);',
    '''Returned to supplier'', ''purchase_return'', v_return_id, auth.uid(), v_cost);
    end if;');
  execute d;
end
$migration$;
