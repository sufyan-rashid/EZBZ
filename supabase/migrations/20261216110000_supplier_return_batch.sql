-- Returning stock to a supplier can name the batch going back (batch_id on an
-- item). That batch's received quantity goes down with the stock, so what is
-- left of every other batch stays the same. Without batch_id nothing changes:
-- the batch that expires first is taken to have gone.
create or replace function public.create_purchase_return(p_business_id uuid, p_supplier_id uuid, p_items jsonb, p_notes text default null::text)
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
  v_batch_id uuid;
  v_batch_left numeric;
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

    -- A named batch: checked before stock moves, as what is left of it
    -- follows the stock.
    v_batch_id := nullif(v_item->>'batch_id', '')::uuid;
    if v_batch_id is not null then
      select remaining into v_batch_left from get_batch_stock(p_business_id, (v_item->>'product_id')::uuid) where id = v_batch_id;
      if v_batch_left is null then
        raise exception 'PURCHASE_BAD_BATCH: That batch of % was not found.', v_prod.name;
      end if;
      if v_qty > v_batch_left then
        raise exception 'PURCHASE_BAD_BATCH: Only % of that batch of % is left.', v_batch_left, v_prod.name;
      end if;
    end if;

    insert into purchase_return_items (purchase_return_id, product_id, quantity, unit_cost, subtotal)
    values (v_return_id, (v_item->>'product_id')::uuid, v_qty, v_cost, round(v_qty * v_cost, 2));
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

    if v_batch_id is not null then
      if (select quantity from product_batches where id = v_batch_id) - v_qty <= 0 then
        delete from product_batches where id = v_batch_id;
      else
        update product_batches set quantity = quantity - v_qty where id = v_batch_id;
      end if;
    end if;

    v_total := v_total + round(v_qty * v_cost, 2);
  end loop;

  update purchase_returns set total = v_total where id = v_return_id;
  perform log_activity(p_business_id, 'supplier_return', jsonb_build_object('total', v_total));
  return jsonb_build_object('purchase_return_id', v_return_id, 'total', v_total);
end;
$function$;

-- Cancelling a purchase takes its whole quantity back out of stock, so the
-- batches that purchase recorded go too. Before this they stayed behind and
-- the expiry list showed stock that was no longer there.
do $patch$
declare
  d text;
  n text;
begin
  d := pg_get_functiondef('public.cancel_purchase(uuid,boolean)'::regprocedure);
  if position('product_batches' in d) = 0 then
    n := replace(d,
      $a$update purchases set status = 'cancelled', cancelled_at = now()$a$,
      $b$delete from product_batches where purchase_id = p_purchase_id;
  update purchases set status = 'cancelled', cancelled_at = now()$b$);
    if n = d then raise exception 'cancel_purchase: status pattern not found'; end if;
    execute n;
  end if;
end
$patch$;
