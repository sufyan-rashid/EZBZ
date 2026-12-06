-- Owners can delete their own business, anyone can delete their own account,
-- and the admin delete-business works again.

-- The activity log wrote a row for every customer, product and member removed
-- while a whole business was being deleted, and that row pointed at the
-- business being deleted, so the delete failed. Nothing is logged for a
-- business that no longer exists.
create or replace function public.log_activity(p_business_id uuid, p_action text, p_details jsonb)
 returns void
 language sql
 security definer
 set search_path to 'public'
as $function$
  insert into activity_log (business_id, user_id, action, details)
  select p_business_id, (select id from profiles where id = auth.uid()), p_action, coalesce(p_details, '{}'::jsonb)
  where exists (select 1 from businesses where id = p_business_id);
$function$;

-- Deletes a business and everything in it. Internal: callers check who may.
create or replace function public.delete_business_everything(p_business_id uuid)
 returns void
 language plpgsql
 security definer
 set search_path to 'public'
as $function$
begin
  -- Rows that point at other rows of the same business without a cascade.
  delete from return_items ri using returns r where ri.return_id = r.id and r.business_id = p_business_id;
  delete from order_items oi using orders o where oi.order_id = o.id and o.business_id = p_business_id;
  -- Orders first, so the "customer still owes money" guard has nothing to block.
  delete from orders where business_id = p_business_id;
  delete from client_operations where business_id = p_business_id;
  delete from businesses where id = p_business_id;
end;
$function$;

-- Deletes a login. Their name is removed from records they made in any
-- business; the records stay. Internal: callers check who may.
create or replace function public.delete_user_everything(p_user_id uuid)
 returns void
 language plpgsql
 security definer
 set search_path to 'public', auth
as $function$
begin
  update orders set created_by = null where created_by = p_user_id;
  update orders set cancelled_by = null where cancelled_by = p_user_id;
  update order_payments set received_by = null where received_by = p_user_id;
  update refunds set refunded_by = null where refunded_by = p_user_id;
  update returns set created_by = null where created_by = p_user_id;
  update customer_payments set created_by = null where created_by = p_user_id;
  update inventory_transactions set created_by = null where created_by = p_user_id;
  update business_invitations set invited_by = null where invited_by = p_user_id;
  -- profiles, memberships and sessions go with the login (cascades).
  delete from auth.users where id = p_user_id;
end;
$function$;

revoke execute on function public.delete_business_everything(uuid) from public, anon, authenticated;
revoke execute on function public.delete_user_everything(uuid) from public, anon, authenticated;

-- Admin: same checks as before, now through the shared helpers.
create or replace function public.admin_delete_business(p_business_id uuid)
 returns void
 language plpgsql
 security definer
 set search_path to 'public'
as $function$
begin
  if not exists (select 1 from profiles where id = auth.uid() and is_platform_admin = true) then
    raise exception 'Not authorized';
  end if;
  if not exists (select 1 from businesses where id = p_business_id) then
    raise exception 'Business not found';
  end if;
  perform delete_business_everything(p_business_id);
end;
$function$;

create or replace function public.admin_delete_user(p_user_id uuid)
 returns void
 language plpgsql
 security definer
 set search_path to 'public', auth
as $function$
declare
  v_sole text;
begin
  if not exists (select 1 from profiles where id = auth.uid() and is_platform_admin = true) then
    raise exception 'Not authorized';
  end if;
  if p_user_id = auth.uid() then
    raise exception 'You cannot delete your own account here.';
  end if;
  if exists (select 1 from profiles where id = p_user_id and is_platform_admin = true) then
    raise exception 'Remove admin access before deleting this account.';
  end if;

  select string_agg(b.name, ', ') into v_sole
  from business_members bm join businesses b on b.id = bm.business_id
  where bm.user_id = p_user_id and bm.role = 'Owner'
    and not exists (
      select 1 from business_members o
      where o.business_id = bm.business_id and o.role = 'Owner' and o.user_id <> p_user_id
    );
  if v_sole is not null then
    raise exception 'SOLE_OWNER: This user is the only owner of: %. Delete those businesses first, or make someone else an owner.', v_sole;
  end if;

  perform delete_user_everything(p_user_id);
end;
$function$;

-- Owner: delete this business and all of its data.
create or replace function public.delete_my_business(p_business_id uuid)
 returns void
 language plpgsql
 security definer
 set search_path to 'public'
as $function$
begin
  if not exists (
    select 1 from business_members
    where business_id = p_business_id and user_id = auth.uid() and role = 'Owner'
  ) then
    raise exception 'Only the owner can delete this business.';
  end if;
  perform delete_business_everything(p_business_id);
end;
$function$;

-- Anyone: delete my own login. Businesses where I am the only owner are
-- deleted with it; in others I am just removed from the team.
create or replace function public.delete_my_account()
 returns void
 language plpgsql
 security definer
 set search_path to 'public', auth
as $function$
declare
  v_uid uuid := auth.uid();
  v_business uuid;
begin
  if v_uid is null then
    raise exception 'Not signed in';
  end if;
  if exists (select 1 from profiles where id = v_uid and is_platform_admin = true) then
    raise exception 'Admin accounts cannot be deleted from the app.';
  end if;

  for v_business in
    select bm.business_id from business_members bm
    where bm.user_id = v_uid and bm.role = 'Owner'
      and not exists (
        select 1 from business_members o
        where o.business_id = bm.business_id and o.role = 'Owner' and o.user_id <> v_uid
      )
  loop
    perform delete_business_everything(v_business);
  end loop;

  perform delete_user_everything(v_uid);
end;
$function$;

revoke execute on function public.delete_my_business(uuid) from public, anon;
revoke execute on function public.delete_my_account() from public, anon;
grant execute on function public.delete_my_business(uuid) to authenticated;
grant execute on function public.delete_my_account() to authenticated;
