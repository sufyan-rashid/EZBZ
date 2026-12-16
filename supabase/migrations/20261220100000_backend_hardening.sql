-- Backend hardening found in the December audit.
--
-- 1. Returns were readable by every member of a shop. Two SELECT policies
--    sat side by side and Postgres lets a row through when any one says
--    yes, so "any member" beat "needs returns view". Now:
--      returns       a member with returns view (module and permission),
--                    or with customers view for returns tied to a customer
--                    (the khata shows their return credit)
--      return_items  a member with returns view only
--
-- 2. Functions that only make sense for a signed-in person could be called
--    with the public anon key. Every one of them already checks auth.uid()
--    inside, so this closes a door that was locked anyway: anon loses
--    execute, signed-in users keep it. Trigger functions are never called
--    directly, so no client role keeps execute on them.
--
-- 3. Indexes for foreign keys the app filters or joins on all the time
--    (order items by order, payments by customer, and so on).

-- 1. Returns visibility ------------------------------------------------------

drop policy if exists returns_select_business_members on public.returns;
drop policy if exists returns_select_requires_permission on public.returns;
create policy returns_select_permitted on public.returns
  for select to authenticated
  using (
    has_permission(business_id, 'returns', 'view')
    or (customer_id is not null and has_permission(business_id, 'customers', 'view'))
  );

drop policy if exists return_items_select_business_members on public.return_items;
drop policy if exists return_items_select_requires_permission on public.return_items;
create policy return_items_select_permitted on public.return_items
  for select to authenticated
  using (
    exists (
      select 1 from public.returns r
      where r.id = return_items.return_id and has_permission(r.business_id, 'returns', 'view')
    )
  );

-- 2. No anon execute ---------------------------------------------------------

do $grants$
declare f record;
begin
  for f in
    select p.oid::regprocedure as sig, p.prorettype = 'trigger'::regtype as is_trigger
    from pg_proc p join pg_namespace n on n.oid = p.pronamespace
    where n.nspname = 'public' and p.prokind = 'f'
      and has_function_privilege('anon', p.oid, 'execute')
  loop
    execute format('revoke execute on function %s from public, anon', f.sig);
    if f.is_trigger then
      execute format('revoke execute on function %s from authenticated', f.sig);
    else
      execute format('grant execute on function %s to authenticated', f.sig);
    end if;
  end loop;
end
$grants$;

-- New functions should start closed too.
alter default privileges in schema public revoke execute on functions from public, anon;

-- 3. Indexes -----------------------------------------------------------------

create index if not exists order_items_order_id_idx on public.order_items (order_id);
create index if not exists order_items_product_id_idx on public.order_items (product_id);
create index if not exists orders_customer_id_idx on public.orders (customer_id);
create index if not exists customer_payments_customer_id_idx on public.customer_payments (customer_id);
create index if not exists customer_payments_business_id_idx on public.customer_payments (business_id);
create index if not exists expenses_business_id_idx on public.expenses (business_id);
create index if not exists inventory_transactions_product_id_idx on public.inventory_transactions (product_id);
create index if not exists inventory_transactions_business_id_idx on public.inventory_transactions (business_id);
create index if not exists returns_customer_id_idx on public.returns (customer_id);
create index if not exists return_items_return_id_idx on public.return_items (return_id);
create index if not exists refunds_order_id_idx on public.refunds (order_id);
create index if not exists purchase_returns_supplier_id_idx on public.purchase_returns (supplier_id);
create index if not exists purchase_returns_business_id_idx on public.purchase_returns (business_id);
create index if not exists purchase_return_items_return_idx on public.purchase_return_items (purchase_return_id);
create index if not exists supplier_payments_business_id_idx on public.supplier_payments (business_id);
create index if not exists products_category_id_idx on public.products (category_id);
create index if not exists product_categories_business_id_idx on public.product_categories (business_id);
create index if not exists business_members_user_id_idx on public.business_members (user_id);

-- 4. A new login without a name in its metadata (made from the Supabase
--    dashboard or an invite link) failed, because profiles.full_name is
--    required. Fall back to the part of the email before the @.

create or replace function public.handle_new_user()
 returns trigger
 language plpgsql
 security definer
 set search_path to 'public'
as $function$
begin
  insert into public.profiles (id, full_name)
  values (
    new.id,
    coalesce(nullif(trim(new.raw_user_meta_data->>'full_name'), ''), split_part(coalesce(new.email, ''), '@', 1), 'User')
  );
  return new;
end;
$function$;
revoke execute on function public.handle_new_user() from public, anon, authenticated;
