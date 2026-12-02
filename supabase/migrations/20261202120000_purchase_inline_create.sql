-- "Maal aaya" in one step: a purchase can create its supplier and new
-- products on the spot, and change the selling price of products whose cost
-- went up. Everything lands together or not at all.
--
-- p_new_supplier: {"name": "...", "phone": "..."} when the supplier is new.
-- Each item is either {"product_id", "quantity", "unit_cost", "new_selling_price"?}
-- or {"new_product": {"name", "unit_type": "each"|"weight", "unit", "selling_price"}, "quantity", "unit_cost"}.

drop function if exists public.create_purchase(uuid, uuid, jsonb, numeric, text, text);

create or replace function public.create_purchase(
  p_business_id uuid, p_supplier_id uuid, p_items jsonb,
  p_amount_paid numeric default null, p_payment_method text default 'cash', p_notes text default null,
  p_new_supplier jsonb default null)
 returns jsonb
 language plpgsql
 security definer
 set search_path to 'public'
as $function$
declare
  v_supplier_id uuid := p_supplier_id;
  v_purchase_id uuid;
  v_number text;
  v_seq integer;
  v_total numeric := 0;
  v_paid numeric;
  v_item jsonb;
  v_items jsonb := '[]'::jsonb;
  v_new jsonb;
  v_product record;
  v_product_id uuid;
  v_qty numeric;
  v_cost numeric;
  v_sell numeric;
  v_line numeric;
  v_new_cost numeric;
  v_unit_type text;
  v_is_owner boolean;
begin
  if not has_permission(p_business_id, 'purchases', 'add') then
    raise exception 'You do not have permission to record purchases';
  end if;
  v_is_owner := is_business_owner(p_business_id);

  if p_items is null or jsonb_typeof(p_items) <> 'array' or jsonb_array_length(p_items) = 0 then
    raise exception 'PURCHASE_EMPTY: Add at least one product to the purchase.';
  end if;

  -- A new supplier typed on the purchase screen.
  if v_supplier_id is null and p_new_supplier is not null and coalesce(trim(p_new_supplier->>'name'), '') <> '' then
    insert into suppliers (business_id, name, phone)
    values (p_business_id, trim(p_new_supplier->>'name'), nullif(trim(p_new_supplier->>'phone'), ''))
    returning id into v_supplier_id;
  elsif v_supplier_id is not null and not exists (select 1 from suppliers where id = v_supplier_id and business_id = p_business_id) then
    raise exception 'Invalid supplier';
  end if;

  -- Check every line, create new products, and work out the total.
  for v_item in select * from jsonb_array_elements(p_items) loop
    v_qty := (v_item->>'quantity')::numeric;
    v_cost := (v_item->>'unit_cost')::numeric;
    v_new := v_item->'new_product';

    if v_new is not null and jsonb_typeof(v_new) = 'object' then
      if not v_is_owner and not has_permission(p_business_id, 'products', 'add') then
        raise exception 'PURCHASE_NO_PRODUCT_PERMISSION: You are not allowed to add new products.';
      end if;
      if coalesce(trim(v_new->>'name'), '') = '' then
        raise exception 'PURCHASE_BAD_PRODUCT: Enter a name for the new product.';
      end if;
      v_unit_type := coalesce(nullif(v_new->>'unit_type', ''), 'each');
      if v_unit_type not in ('each', 'weight') then
        raise exception 'PURCHASE_BAD_PRODUCT: A new product is sold by piece or by weight.';
      end if;
      v_sell := (v_new->>'selling_price')::numeric;
      if v_sell is null or v_sell < 0 then
        raise exception 'PURCHASE_BAD_PRODUCT: Enter the selling price of %.', trim(v_new->>'name');
      end if;
      if v_cost is null or v_cost < 0 then
        raise exception 'PURCHASE_BAD_COST: Enter the cost of %.', trim(v_new->>'name');
      end if;
      -- Stock starts at 0; this purchase adds it below.
      insert into products (business_id, name, selling_price, cost_price, stock_quantity, unit_type, unit)
      values (p_business_id, trim(v_new->>'name'), round(v_sell, 2), v_cost, 0, v_unit_type,
              case when v_unit_type = 'weight' then coalesce(nullif(v_new->>'unit', ''), 'kg') else null end)
      returning id into v_product_id;
    else
      v_product_id := (v_item->>'product_id')::uuid;
    end if;

    select name, unit_type into v_product from products where id = v_product_id and business_id = p_business_id;
    if not found then raise exception 'Invalid product in purchase'; end if;
    if v_qty is null or v_qty <= 0 then
      raise exception 'PURCHASE_BAD_QUANTITY: The quantity of % must be more than 0.', v_product.name;
    end if;
    if v_product.unit_type in ('each', 'pack') and v_qty <> trunc(v_qty) then
      raise exception 'PURCHASE_BAD_QUANTITY: % is counted in whole pieces, so its quantity can''t be %.', v_product.name, v_qty;
    end if;
    if v_cost is null or v_cost < 0 then
      raise exception 'PURCHASE_BAD_COST: Enter the cost of %.', v_product.name;
    end if;

    -- A new selling price for an existing product whose cost changed.
    v_sell := nullif(v_item->>'new_selling_price', '')::numeric;
    if v_new is null and v_sell is not null then
      if not v_is_owner and not has_permission(p_business_id, 'products', 'edit') then
        raise exception 'PURCHASE_NO_PRICE_PERMISSION: You are not allowed to change selling prices.';
      end if;
      if v_sell < 0 then raise exception 'PURCHASE_BAD_PRICE: The selling price of % can''t be less than 0.', v_product.name; end if;
      update products set selling_price = round(v_sell, 2), updated_at = now() where id = v_product_id;
    end if;

    v_total := v_total + round(v_qty * v_cost, 2);
    v_items := v_items || jsonb_build_object('product_id', v_product_id, 'quantity', v_qty, 'unit_cost', v_cost);
  end loop;

  v_paid := round(coalesce(p_amount_paid, v_total), 2);
  if v_paid < 0 or v_paid > v_total then
    raise exception 'PURCHASE_BAD_PAYMENT: The amount paid must be between 0 and the purchase total.';
  end if;
  if v_supplier_id is null and v_paid < v_total then
    raise exception 'PURCHASE_SUPPLIER_REQUIRED: Choose a supplier to buy on credit.';
  end if;

  update businesses set next_purchase_number = next_purchase_number + 1
  where id = p_business_id returning next_purchase_number - 1 into v_seq;
  v_number := 'PUR-' || lpad(v_seq::text, 4, '0');

  insert into purchases (business_id, supplier_id, purchase_number, total, amount_paid, payment_method, notes, created_by)
  values (p_business_id, v_supplier_id, v_number, v_total, v_paid, coalesce(nullif(p_payment_method, ''), 'cash'), nullif(trim(p_notes), ''), auth.uid())
  returning id into v_purchase_id;

  for v_item in select * from jsonb_array_elements(v_items) loop
    v_product_id := (v_item->>'product_id')::uuid;
    v_qty := (v_item->>'quantity')::numeric;
    v_cost := (v_item->>'unit_cost')::numeric;
    v_line := round(v_qty * v_cost, 2);
    select stock_quantity, cost_price into v_product from products where id = v_product_id for update;

    v_new_cost := case
      when v_product.stock_quantity > 0 then
        round((v_product.stock_quantity * v_product.cost_price + v_qty * v_cost) / (v_product.stock_quantity + v_qty), 4)
      else v_cost end;

    insert into purchase_items (purchase_id, product_id, quantity, unit_cost, subtotal)
    values (v_purchase_id, v_product_id, v_qty, v_cost, v_line);

    update products set stock_quantity = stock_quantity + v_qty, cost_price = v_new_cost, updated_at = now()
    where id = v_product_id;

    insert into inventory_transactions (business_id, product_id, type, quantity, previous_quantity, new_quantity, reason, reference_type, reference_id, created_by, unit_cost)
    values (p_business_id, v_product_id, 'purchase', v_qty, v_product.stock_quantity, v_product.stock_quantity + v_qty,
            'Purchase ' || v_number, 'purchase', v_purchase_id, auth.uid(), v_cost);
  end loop;

  return jsonb_build_object('purchase_id', v_purchase_id, 'purchase_number', v_number, 'total', v_total,
    'amount_paid', v_paid, 'supplier_id', v_supplier_id);
end;
$function$;
