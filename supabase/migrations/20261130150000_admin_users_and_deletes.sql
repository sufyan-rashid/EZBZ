-- Admin panel: a Users section (who is in which business) and deleting
-- businesses or users. Platform admins only.

create or replace function public.admin_list_users()
 returns table(
   user_id uuid, email text, full_name text, created_at timestamptz, last_sign_in_at timestamptz,
   email_confirmed boolean, is_platform_admin boolean, businesses jsonb)
 language plpgsql
 stable security definer
 set search_path to 'public'
as $function$
begin
  if not exists (select 1 from profiles pr where pr.id = auth.uid() and pr.is_platform_admin = true) then
    raise exception 'Not authorized';
  end if;

  return query
  select u.id, u.email::text, p.full_name, u.created_at, u.last_sign_in_at,
    u.email_confirmed_at is not null, coalesce(p.is_platform_admin, false),
    coalesce((
      select jsonb_agg(jsonb_build_object('business_id', b.id, 'name', b.name, 'role', bm.role, 'joined_at', bm.created_at)
        order by b.name)
      from business_members bm join businesses b on b.id = bm.business_id
      where bm.user_id = u.id
    ), '[]'::jsonb)
  from auth.users u
  left join profiles p on p.id = u.id
  order by u.created_at desc;
end;
$function$;

-- Deletes a business and everything in it (products, sales, customers,
-- payments, team links). The people stay as users.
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

  -- Rows that point at other rows of the same business without a cascade.
  delete from return_items ri using returns r where ri.return_id = r.id and r.business_id = p_business_id;
  delete from order_items oi using orders o where oi.order_id = o.id and o.business_id = p_business_id;
  -- Orders first, so the "customer still owes money" guard has nothing to block.
  delete from orders where business_id = p_business_id;
  delete from client_operations where business_id = p_business_id;
  delete from businesses where id = p_business_id;
end;
$function$;

-- Deletes a user's login. Their name is removed from records they created in
-- any business; the records themselves stay. Refused while they are the only
-- owner of a business, so no business is left without an owner.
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

revoke execute on function public.admin_list_users() from anon;
revoke execute on function public.admin_delete_business(uuid) from anon;
revoke execute on function public.admin_delete_user(uuid) from anon;
