-- The platform admin can delete any business or user, whatever is still owed
-- in it. The balance guards on single customers and suppliers stay for shop
-- staff; they step aside only while a whole business is being deleted.

create or replace function public.prevent_delete_supplier_with_balance()
 returns trigger
 language plpgsql
 security definer
 set search_path to 'public'
as $function$
declare v_balance numeric;
begin
  if current_setting('ezbz.deleting_business', true) = old.business_id::text then
    return old;
  end if;
  select coalesce(sum(total - amount_paid), 0) into v_balance from purchases where supplier_id = old.id and status <> 'cancelled';
  v_balance := v_balance - coalesce((select sum(amount) from supplier_payments where supplier_id = old.id), 0)
                         - coalesce((select sum(total) from purchase_returns where supplier_id = old.id), 0);
  if abs(round(v_balance, 2)) > 0 then
    raise exception 'SUPPLIER_HAS_BALANCE: Settle the balance of Rs. % with this supplier before deleting them.', round(v_balance, 2);
  end if;
  return old;
end;
$function$;

create or replace function public.prevent_delete_customer_with_balance()
 returns trigger
 language plpgsql
 security definer
 set search_path to 'public'
as $function$
declare
  v_due numeric;
begin
  if current_setting('ezbz.deleting_business', true) = old.business_id::text then
    return old;
  end if;
  select coalesce(sum(total - amount_paid - credited_amount), 0) into v_due
  from orders
  where customer_id = old.id and status = 'completed' and total - amount_paid - credited_amount > 0;

  if round(v_due, 2) > 0 then
    raise exception 'CUSTOMER_HAS_BALANCE: This customer still owes Rs. %. Collect or settle the balance before deleting them.', round(v_due, 2);
  end if;
  return old;
end;
$function$;

create or replace function public.delete_business_everything(p_business_id uuid)
 returns void
 language plpgsql
 security definer
 set search_path to 'public'
as $function$
begin
  -- Lets the per-row guards know the whole business is going (this transaction only).
  perform set_config('ezbz.deleting_business', p_business_id::text, true);
  delete from return_items ri using returns r where ri.return_id = r.id and r.business_id = p_business_id;
  delete from order_items oi using orders o where oi.order_id = o.id and o.business_id = p_business_id;
  delete from orders where business_id = p_business_id;
  delete from client_operations where business_id = p_business_id;
  delete from businesses where id = p_business_id;
  perform set_config('ezbz.deleting_business', '', true);
end;
$function$;
revoke all on function public.delete_business_everything(uuid) from public, anon, authenticated;

-- Any user but yourself (so the admin can't lock themselves out). A business
-- they are the only owner of goes with them.
create or replace function public.admin_delete_user(p_user_id uuid)
 returns void
 language plpgsql
 security definer
 set search_path to 'public', 'auth'
as $function$
declare
  v_business uuid;
begin
  if not exists (select 1 from profiles where id = auth.uid() and is_platform_admin = true) then
    raise exception 'Not authorized';
  end if;
  if p_user_id = auth.uid() then
    raise exception 'You cannot delete your own account here.';
  end if;
  for v_business in
    select bm.business_id from business_members bm
    where bm.user_id = p_user_id and bm.role = 'Owner'
      and not exists (
        select 1 from business_members o
        where o.business_id = bm.business_id and o.role = 'Owner' and o.user_id <> p_user_id)
  loop
    perform delete_business_everything(v_business);
  end loop;
  perform delete_user_everything(p_user_id);
end;
$function$;
