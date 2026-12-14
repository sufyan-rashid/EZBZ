-- More than one barcode per product: the same item often comes in boxes
-- from different batches or companies, each with its own barcode.
-- products.sku stays the main barcode (older app versions read only that);
-- product_barcodes holds any number of extra ones.

create table if not exists public.product_barcodes (
  id uuid primary key default gen_random_uuid(),
  business_id uuid not null references public.businesses(id) on delete cascade,
  product_id uuid not null references public.products(id) on delete cascade,
  code text not null check (length(trim(code)) > 0),
  created_at timestamptz not null default now(),
  created_by uuid references auth.users(id) on delete set null
);
create unique index if not exists product_barcodes_business_code_key on public.product_barcodes (business_id, lower(code));
create index if not exists product_barcodes_product_idx on public.product_barcodes (product_id);

alter table public.product_barcodes enable row level security;
drop policy if exists product_barcodes_select on public.product_barcodes;
create policy product_barcodes_select on public.product_barcodes
  for select using (business_id in (select business_id from business_members where user_id = auth.uid()));
revoke insert, update, delete on public.product_barcodes from anon, authenticated;

-- Adds a barcode to a product. A code already on another (active) product is
-- refused with the same error a duplicate main barcode gives (23505).
create or replace function public.add_product_barcode(p_product_id uuid, p_code text)
 returns uuid
 language plpgsql
 security definer
 set search_path to 'public'
as $function$
declare
  v_business_id uuid;
  v_code text := trim(coalesce(p_code, ''));
  v_owner record;
  v_id uuid;
begin
  select business_id into v_business_id from products where id = p_product_id and is_active;
  if v_business_id is null then raise exception 'Product not found'; end if;
  if not has_permission(v_business_id, 'products', 'edit') then
    raise exception 'You do not have permission to change products';
  end if;
  if v_code = '' then raise exception 'BARCODE_EMPTY: Scan or type a barcode.'; end if;

  -- Main barcode of a product.
  select id, name into v_owner from products
  where business_id = v_business_id and is_active and lower(trim(sku)) = lower(v_code)
  limit 1;
  if v_owner.id = p_product_id then return null; end if;
  if v_owner.id is not null then
    raise exception using errcode = '23505', message = format('BARCODE_IN_USE: %s already has this barcode.', v_owner.name);
  end if;

  -- Extra barcode of a product. One left on a deleted product is freed.
  select pb.id, pb.product_id, p.name, p.is_active into v_owner
  from product_barcodes pb join products p on p.id = pb.product_id
  where pb.business_id = v_business_id and lower(pb.code) = lower(v_code);
  if v_owner.id is not null then
    if v_owner.product_id = p_product_id then return v_owner.id; end if;
    if v_owner.is_active then
      raise exception using errcode = '23505', message = format('BARCODE_IN_USE: %s already has this barcode.', v_owner.name);
    end if;
    delete from product_barcodes where id = v_owner.id;
  end if;

  insert into product_barcodes (business_id, product_id, code, created_by)
  values (v_business_id, p_product_id, v_code, auth.uid())
  returning id into v_id;
  return v_id;
end;
$function$;
revoke execute on function public.add_product_barcode(uuid, text) from public, anon;
grant execute on function public.add_product_barcode(uuid, text) to authenticated;

create or replace function public.remove_product_barcode(p_id uuid)
 returns void
 language plpgsql
 security definer
 set search_path to 'public'
as $function$
declare
  v_business_id uuid;
begin
  select business_id into v_business_id from product_barcodes where id = p_id;
  if v_business_id is null then return; end if;
  if not has_permission(v_business_id, 'products', 'edit') then
    raise exception 'You do not have permission to change products';
  end if;
  delete from product_barcodes where id = p_id;
end;
$function$;
revoke execute on function public.remove_product_barcode(uuid) from public, anon;
grant execute on function public.remove_product_barcode(uuid) to authenticated;

-- A main barcode may not be one that another active product already has
-- as an extra barcode.
create or replace function public.check_product_sku_free()
 returns trigger
 language plpgsql
 security definer
 set search_path to 'public'
as $function$
declare
  v_name text;
begin
  if new.sku is null or trim(new.sku) = '' or not new.is_active then return new; end if;
  select p.name into v_name
  from product_barcodes pb join products p on p.id = pb.product_id
  where pb.business_id = new.business_id and lower(pb.code) = lower(trim(new.sku))
    and pb.product_id <> new.id and p.is_active
  limit 1;
  if v_name is not null then
    raise exception using errcode = '23505', message = format('BARCODE_IN_USE: %s already has this barcode.', v_name);
  end if;
  return new;
end;
$function$;
revoke execute on function public.check_product_sku_free() from public, anon, authenticated;

drop trigger if exists products_sku_free on public.products;
create trigger products_sku_free
  before insert or update of sku, is_active on public.products
  for each row execute function public.check_product_sku_free();
