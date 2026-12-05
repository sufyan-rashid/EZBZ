-- Supplier discounts and bonus stock on purchases:
-- * a discount on the whole bill (Rs or %), spread over the lines by value
-- * a discount on one line (Rs or %)
-- * free / bonus quantity on a line ("12 + 1 free"): added to stock, not paid for
-- Each product's cost becomes what was really paid per unit received.

alter table public.purchases add column if not exists subtotal numeric(12,2);
alter table public.purchases add column if not exists discount_type text not null default 'flat';
alter table public.purchases add column if not exists discount_value numeric(12,2) not null default 0;
alter table public.purchases add column if not exists discount_amount numeric(12,2) not null default 0;

alter table public.purchase_items add column if not exists free_quantity numeric(10,3) not null default 0;
alter table public.purchase_items add column if not exists list_unit_cost numeric(12,4);
alter table public.purchase_items add column if not exists discount_amount numeric(12,2) not null default 0;

drop function if exists public.create_purchase(uuid, uuid, jsonb, numeric, text, text, jsonb);

-- Items: {"product_id" | "new_product", "quantity", "unit_cost", "free_quantity"?,
--         "discount_type"?: "flat"|"percentage", "discount_value"?, "new_selling_price"?}
create or replace function public.create_purchase(
  p_business_id uuid, p_supplier_id uuid, p_items jsonb,
  p_amount_paid numeric default null, p_payment_method text default 'cash', p_notes text default null,
  p_new_supplier jsonb default null,
  p_discount_type text default 'flat', p_discount_value numeric default 0)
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
  v_subtotal numeric := 0;
  v_bill_discount numeric := 0;
  v_total numeric;
  v_paid numeric;
  v_item jsonb;
  v_items jsonb := '[]'::jsonb;
  v_new jsonb;
  v_product record;
  v_product_id uuid;
  v_qty numeric;
  v_free numeric;
  v_cost numeric;
  v_sell numeric;
  v_gross numeric;
  v_line_discount numeric;
  v_dvalue numeric;
  v_net numeric;
  v_final numeric;
  v_allocated numeric := 0;
  v_count integer;
  v_i integer := 0;
  v_received numeric;
  v_unit_cost numeric;
  v_new_cost numeric;
  v_unit_type text;
  v_pack_size numeric;
  v_pack_price numeric;
  v_is_owner boolean;
begin
  if not has_permission(p_business_id, 'purchases', 'add') then
    raise exception 'You do not have permission to record purchases';
  end if;
  v_is_owner := is_business_owner(p_business_id);

  if p_items is null or jsonb_typeof(p_items) <> 'array' or jsonb_array_length(p_items) = 0 then
    raise exception 'PURCHASE_EMPTY: Add at least one product to the purchase.';
  end if;

  if v_supplier_id is null and p_new_supplier is not null and coalesce(trim(p_new_supplier->>'name'), '') <> '' then
    insert into suppliers (business_id, name, phone)
    values (p_business_id, trim(p_new_supplier->>'name'), nullif(trim(p_new_supplier->>'phone'), ''))
    returning id into v_supplier_id;
  elsif v_supplier_id is not null and not exists (select 1 from suppliers where id = v_supplier_id and business_id = p_business_id) then
    raise exception 'Invalid supplier';
  end if;

  -- Pass 1: check lines, create new products, apply line discounts.
  for v_item in select * from jsonb_array_elements(p_items) loop
    v_qty := (v_item->>'quantity')::numeric;
    v_free := coalesce(nullif(v_item->>'free_quantity', '')::numeric, 0);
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
      if v_unit_type not in ('each', 'weight', 'pack') then
        raise exception 'PURCHASE_BAD_PRODUCT: A new product is sold by piece, weight or pack.';
      end if;
      v_pack_size := null;
      v_pack_price := null;
      if v_unit_type = 'pack' then
        v_pack_size := (v_new->>'pack_size')::numeric;
        v_pack_price := (v_new->>'pack_price')::numeric;
        if v_pack_size is null or v_pack_size <= 0 or v_pack_size <> trunc(v_pack_size) then
          raise exception 'PURCHASE_BAD_PRODUCT: Enter how many units are in one pack of %.', trim(v_new->>'name');
        end if;
        if v_pack_price is null or v_pack_price < 0 then
          raise exception 'PURCHASE_BAD_PRODUCT: Enter the price of a full pack of %.', trim(v_new->>'name');
        end if;
        if coalesce(trim(v_new->>'unit'), '') = '' then
          raise exception 'PURCHASE_BAD_PRODUCT: Enter the unit name of %, e.g. tablet.', trim(v_new->>'name');
        end if;
      end if;
      v_sell := (v_new->>'selling_price')::numeric;
      if v_sell is null or v_sell < 0 then
        raise exception 'PURCHASE_BAD_PRODUCT: Enter the selling price of %.', trim(v_new->>'name');
      end if;
      if v_cost is null or v_cost < 0 then
        raise exception 'PURCHASE_BAD_COST: Enter the cost of %.', trim(v_new->>'name');
      end if;
      insert into products (business_id, name, selling_price, cost_price, stock_quantity, unit_type, unit, pack_size, pack_price)
      values (p_business_id, trim(v_new->>'name'), round(v_sell, 2), v_cost, 0, v_unit_type,
              case when v_unit_type = 'weight' then coalesce(nullif(v_new->>'unit', ''), 'kg')
                   when v_unit_type = 'pack' then trim(v_new->>'unit') else null end,
              v_pack_size, round(v_pack_price, 2))
      returning id into v_product_id;
    else
      v_product_id := (v_item->>'product_id')::uuid;
    end if;

    select name, unit_type into v_product from products where id = v_product_id and business_id = p_business_id;
    if not found then raise exception 'Invalid product in purchase'; end if;
    if v_qty is null or v_qty <= 0 then
      raise exception 'PURCHASE_BAD_QUANTITY: The quantity of % must be more than 0.', v_product.name;
    end if;
    if v_free < 0 then
      raise exception 'PURCHASE_BAD_QUANTITY: The free quantity of % can''t be less than 0.', v_product.name;
    end if;
    if v_product.unit_type in ('each', 'pack') and (v_qty <> trunc(v_qty) or v_free <> trunc(v_free)) then
      raise exception 'PURCHASE_BAD_QUANTITY: % is counted in whole pieces.', v_product.name;
    end if;
    if v_cost is null or v_cost < 0 then
      raise exception 'PURCHASE_BAD_COST: Enter the cost of %.', v_product.name;
    end if;

    v_sell := nullif(v_item->>'new_selling_price', '')::numeric;
    if v_new is null and v_sell is not null then
      if not v_is_owner and not has_permission(p_business_id, 'products', 'edit') then
        raise exception 'PURCHASE_NO_PRICE_PERMISSION: You are not allowed to change selling prices.';
      end if;
      if v_sell < 0 then raise exception 'PURCHASE_BAD_PRICE: The selling price of % can''t be less than 0.', v_product.name; end if;
      update products set selling_price = round(v_sell, 2), updated_at = now() where id = v_product_id;
    end if;

    v_gross := round(v_qty * v_cost, 2);
    v_dvalue := coalesce(nullif(v_item->>'discount_value', '')::numeric, 0);
    if v_dvalue < 0 then
      raise exception 'PURCHASE_BAD_DISCOUNT: The discount on % can''t be less than 0.', v_product.name;
    end if;
    if coalesce(v_item->>'discount_type', 'flat') = 'percentage' then
      if v_dvalue > 100 then raise exception 'PURCHASE_BAD_DISCOUNT: The discount on % can''t be more than 100%%.', v_product.name; end if;
      v_line_discount := round(v_gross * v_dvalue / 100, 2);
    else
      if v_dvalue > v_gross then raise exception 'PURCHASE_BAD_DISCOUNT: The discount on % is more than its amount.', v_product.name; end if;
      v_line_discount := round(v_dvalue, 2);
    end if;
    v_net := v_gross - v_line_discount;
    v_subtotal := v_subtotal + v_net;

    v_items := v_items || jsonb_build_object('product_id', v_product_id, 'quantity', v_qty, 'free', v_free,
      'list_cost', v_cost, 'net', v_net, 'line_discount', v_line_discount);
  end loop;

  -- Discount on the whole bill.
  p_discount_value := coalesce(p_discount_value, 0);
  if p_discount_value < 0 then raise exception 'PURCHASE_BAD_DISCOUNT: The bill discount can''t be less than 0.'; end if;
  if coalesce(p_discount_type, 'flat') = 'percentage' then
    if p_discount_value > 100 then raise exception 'PURCHASE_BAD_DISCOUNT: The bill discount can''t be more than 100%%.'; end if;
    v_bill_discount := round(v_subtotal * p_discount_value / 100, 2);
  else
    if p_discount_value > v_subtotal then raise exception 'PURCHASE_BAD_DISCOUNT: The bill discount is more than the bill.'; end if;
    v_bill_discount := round(p_discount_value, 2);
  end if;
  v_total := v_subtotal - v_bill_discount;

  v_paid := round(coalesce(p_amount_paid, v_total), 2);
  if v_paid < 0 or v_paid > v_total then
    raise exception 'PURCHASE_BAD_PAYMENT: The amount paid must be between 0 and the bill total.';
  end if;
  if v_supplier_id is null and v_paid < v_total then
    raise exception 'PURCHASE_SUPPLIER_REQUIRED: Choose a supplier to buy on credit.';
  end if;

  update businesses set next_purchase_number = next_purchase_number + 1
  where id = p_business_id returning next_purchase_number - 1 into v_seq;
  v_number := 'PUR-' || lpad(v_seq::text, 4, '0');

  insert into purchases (business_id, supplier_id, purchase_number, subtotal, discount_type, discount_value, discount_amount,
                         total, amount_paid, payment_method, notes, created_by)
  values (p_business_id, v_supplier_id, v_number, v_subtotal, coalesce(p_discount_type, 'flat'), p_discount_value, v_bill_discount,
          v_total, v_paid, coalesce(nullif(p_payment_method, ''), 'cash'), nullif(trim(p_notes), ''), auth.uid())
  returning id into v_purchase_id;

  -- Pass 2: spread the bill discount by line value, then stock and cost.
  v_count := jsonb_array_length(v_items);
  for v_item in select * from jsonb_array_elements(v_items) loop
    v_i := v_i + 1;
    v_product_id := (v_item->>'product_id')::uuid;
    v_qty := (v_item->>'quantity')::numeric;
    v_free := (v_item->>'free')::numeric;
    v_net := (v_item->>'net')::numeric;
    if v_i = v_count then
      v_final := v_net - (v_bill_discount - v_allocated);
    else
      v_final := case when v_subtotal > 0 then round(v_net - v_bill_discount * v_net / v_subtotal, 2) else v_net end;
      v_allocated := v_allocated + (v_net - v_final);
    end if;
    v_received := v_qty + v_free;
    v_unit_cost := round(v_final / v_received, 4);

    select stock_quantity, cost_price into v_product from products where id = v_product_id for update;
    v_new_cost := case
      when v_product.stock_quantity > 0 then
        round((v_product.stock_quantity * v_product.cost_price + v_final) / (v_product.stock_quantity + v_received), 4)
      else v_unit_cost end;

    insert into purchase_items (purchase_id, product_id, quantity, unit_cost, subtotal, free_quantity, list_unit_cost, discount_amount)
    values (v_purchase_id, v_product_id, v_received, v_unit_cost, v_final, v_free, (v_item->>'list_cost')::numeric,
            (v_item->>'line_discount')::numeric + (v_net - v_final));

    update products set stock_quantity = stock_quantity + v_received, cost_price = v_new_cost, updated_at = now()
    where id = v_product_id;

    insert into inventory_transactions (business_id, product_id, type, quantity, previous_quantity, new_quantity, reason, reference_type, reference_id, created_by, unit_cost)
    values (p_business_id, v_product_id, 'purchase', v_received, v_product.stock_quantity, v_product.stock_quantity + v_received,
            'Purchase ' || v_number, 'purchase', v_purchase_id, auth.uid(), v_unit_cost);
  end loop;

  return jsonb_build_object('purchase_id', v_purchase_id, 'purchase_number', v_number, 'subtotal', v_subtotal,
    'discount', v_bill_discount, 'total', v_total, 'amount_paid', v_paid, 'supplier_id', v_supplier_id);
end;
$function$;
