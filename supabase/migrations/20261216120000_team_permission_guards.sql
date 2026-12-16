-- Team safety. Before this:
-- * an invite could carry the role name "Owner", and whoever accepted it
--   became a full owner (has_permission treats role 'Owner' as everything);
-- * a member allowed to edit the team could edit their own access, or give
--   someone access they don't have themselves;
-- * a member allowed to remove people could remove a co-owner;
-- * invitations could be inserted or changed straight in the table,
--   skipping all of the checks above.
-- Owners are made only with promote_to_co_owner.

-- True when the caller may hand out every flag in p_permissions: owners may
-- give anything; others only what they have, and number limits no higher
-- than their own.
create or replace function public.can_grant_permissions(p_business_id uuid, p_permissions jsonb)
 returns boolean
 language plpgsql
 stable
 security definer
 set search_path to 'public'
as $function$
declare
  v_role text;
  v_mine jsonb;
  f text;
  v jsonb;
  k text;
  x jsonb;
begin
  select role, permissions into v_role, v_mine from business_members
  where business_id = p_business_id and user_id = auth.uid();
  if v_role is null then return false; end if;
  if v_role = 'Owner' then return true; end if;
  if p_permissions is null or jsonb_typeof(p_permissions) <> 'object' then return true; end if;
  for f, v in select * from jsonb_each(p_permissions) loop
    if jsonb_typeof(v) <> 'object' then continue; end if;
    for k, x in select * from jsonb_each(v) loop
      if x = 'true'::jsonb and (v_mine -> f -> k) is distinct from 'true'::jsonb then
        return false;
      end if;
      if jsonb_typeof(x) = 'number' and jsonb_typeof(v_mine -> f -> k) = 'number'
         and x::text::numeric > (v_mine -> f ->> k)::numeric then
        return false;
      end if;
    end loop;
  end loop;
  return true;
end;
$function$;
revoke all on function public.can_grant_permissions(uuid, jsonb) from public, anon, authenticated;

create or replace function public.invite_team_member(p_business_id uuid, p_email text, p_role_label text, p_permissions jsonb)
 returns void
 language plpgsql
 security definer
 set search_path to 'public'
as $function$
declare
  v_business_id uuid := p_business_id;
  v_max_users integer;
  v_current_count integer;
begin
  if not has_permission(v_business_id, 'team', 'add') then
    raise exception 'You do not have permission to manage the team';
  end if;
  if lower(trim(coalesce(p_role_label, ''))) = 'owner' then
    raise exception 'TEAM_BAD_ROLE: "Owner" can''t be used as a role name. Add the person first, then make them a co-owner from their page.';
  end if;
  if not can_grant_permissions(v_business_id, p_permissions) then
    raise exception 'TEAM_TOO_MUCH: You can only give access that you have yourself.';
  end if;

  select max_users into v_max_users from subscriptions where business_id = v_business_id;
  select count(*) into v_current_count from business_members where business_id = v_business_id;
  v_current_count := v_current_count + (select count(*) from business_invitations where business_id = v_business_id and status = 'pending');

  if v_current_count >= v_max_users then raise exception 'User limit reached for your plan'; end if;
  if exists (select 1 from business_invitations where business_id = v_business_id and lower(email) = lower(trim(p_email)) and status = 'pending') then
    raise exception 'An invitation for this email is already pending';
  end if;

  insert into business_invitations (business_id, email, role, permissions, invited_by)
  values (v_business_id, lower(trim(p_email)), coalesce(nullif(trim(p_role_label), ''), 'Team Member'), p_permissions, auth.uid());
end;
$function$;

create or replace function public.update_member_permissions(p_member_id uuid, p_permissions jsonb)
 returns void
 language plpgsql
 security definer
 set search_path to 'public'
as $function$
declare
  v_business_id uuid;
  v_role text;
  v_user uuid;
begin
  select business_id, role, user_id into v_business_id, v_role, v_user from business_members where id = p_member_id;
  if v_business_id is null then
    raise exception 'Team member not found';
  end if;
  if not has_permission(v_business_id, 'team', 'edit') then
    raise exception 'You do not have permission to manage the team';
  end if;
  if v_role = 'Owner' then
    raise exception 'Owner permissions cannot be edited';
  end if;
  if v_user = auth.uid() then
    raise exception 'TEAM_SELF: You can''t change your own access. Ask the owner.';
  end if;
  if not can_grant_permissions(v_business_id, p_permissions) then
    raise exception 'TEAM_TOO_MUCH: You can only give access that you have yourself.';
  end if;
  update business_members set permissions = p_permissions where id = p_member_id;
end;
$function$;

create or replace function public.remove_team_member(p_member_id uuid)
 returns void
 language plpgsql
 security definer
 set search_path to 'public'
as $function$
declare
  v_business_id uuid;
  v_role text;
  v_caller_member_id uuid;
  v_owner_count integer;
begin
  select business_id, role into v_business_id, v_role from business_members where id = p_member_id;
  if v_business_id is null then
    raise exception 'Team member not found';
  end if;
  if not has_permission(v_business_id, 'team', 'delete') then
    raise exception 'You do not have permission to manage the team';
  end if;

  select id into v_caller_member_id from business_members
  where business_id = v_business_id and user_id = auth.uid();
  if v_caller_member_id = p_member_id then
    raise exception 'You cannot remove yourself';
  end if;

  if v_role = 'Owner' then
    if not is_business_owner(v_business_id) then
      raise exception 'TEAM_OWNER: Only an owner can remove an owner.';
    end if;
    select count(*) into v_owner_count from business_members
    where business_id = v_business_id and role = 'Owner';
    if v_owner_count <= 1 then
      raise exception 'Cannot remove the only owner of the business';
    end if;
  end if;

  delete from business_members where id = p_member_id;
end;
$function$;

-- Invitations are made only through invite_team_member. Listing and
-- withdrawing them from the app still work (select and delete stay).
revoke insert, update on public.business_invitations from anon, authenticated;

-- Advance payments are part of a customer's khata. Staff who may see the
-- khata (customers view) now see them too, not only those who may take
-- payments (orders edit).
drop policy if exists customer_payments_select_requires_permission on public.customer_payments;
create policy customer_payments_select_requires_permission on public.customer_payments
  for select using (
    has_permission(business_id, 'orders', 'edit') or has_permission(business_id, 'customers', 'view')
  );

-- Removing a product (is_active false) or bringing it back needs products
-- delete, as the app's Remove button does. Before, products edit was enough
-- when the table was changed directly.
create or replace function public.products_guard_remove()
 returns trigger
 language plpgsql
 security definer
 set search_path to 'public'
as $function$
begin
  if new.is_active is distinct from old.is_active and auth.uid() is not null
     and not has_permission(new.business_id, 'products', 'delete') then
    raise exception 'PRODUCT_NO_DELETE: You don''t have permission to remove products.';
  end if;
  return new;
end;
$function$;
revoke all on function public.products_guard_remove() from public, anon, authenticated;
drop trigger if exists products_guard_remove on public.products;
create trigger products_guard_remove before update of is_active on public.products
  for each row execute function public.products_guard_remove();
