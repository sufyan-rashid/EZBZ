-- Receipt settings, monthly repeating expenses, raising prices in bulk, and a
-- pay-by date on supplier bills.

-- ===== Receipt settings per business =====
alter table public.businesses add column if not exists receipt_footer text;
alter table public.businesses add column if not exists receipt_show_logo boolean not null default true;
alter table public.businesses add column if not exists receipt_width integer not null default 80
  check (receipt_width in (58, 80));

-- ===== Expenses that repeat every month (rent, salary, bills) =====
alter table public.expenses add column if not exists repeat_monthly boolean not null default false;
alter table public.expenses add column if not exists recurring_parent_id uuid references public.expenses(id) on delete set null;

-- Adds this month's copy of every repeating expense whose day has come and
-- that hasn't been added yet. Safe to call as often as you like.
create or replace function public.create_due_recurring_expenses(p_business_id uuid)
 returns integer
 language plpgsql
 security definer
 set search_path to 'public'
as $function$
declare
  v_today date := (now() at time zone 'Asia/Karachi')::date;
  v_month_start date := date_trunc('month', v_today)::date;
  v_last_day integer := extract(day from (date_trunc('month', v_today) + interval '1 month - 1 day'))::integer;
  v_t record;
  v_due date;
  v_count integer := 0;
begin
  if not has_permission(p_business_id, 'expenses', 'add') then
    return 0;
  end if;
  for v_t in
    select * from expenses
    where business_id = p_business_id and repeat_monthly and recurring_parent_id is null
      and date < v_month_start
  loop
    v_due := v_month_start + (least(extract(day from v_t.date)::integer, v_last_day) - 1);
    continue when v_due > v_today;
    continue when exists (
      select 1 from expenses
      where recurring_parent_id = v_t.id and date >= v_month_start and date < (v_month_start + interval '1 month')::date
    );
    insert into expenses (business_id, title, category, amount, date, notes, recurring_parent_id)
    values (p_business_id, v_t.title, v_t.category, v_t.amount, v_due, v_t.notes, v_t.id);
    v_count := v_count + 1;
  end loop;
  return v_count;
end;
$function$;

-- ===== Raise (or lower) selling prices in one go =====
create or replace function public.bulk_update_prices(p_business_id uuid, p_category_id uuid, p_percent numeric, p_round_to numeric default 1)
 returns integer
 language plpgsql
 security definer
 set search_path to 'public'
as $function$
declare
  v_round numeric := greatest(coalesce(p_round_to, 1), 0.01);
  v_count integer;
begin
  if not has_permission(p_business_id, 'products', 'edit') then
    raise exception 'You do not have permission to change prices';
  end if;
  if p_percent is null or p_percent <= -100 or p_percent > 500 then
    raise exception 'BULK_PRICE_BAD: Enter a change between -99%% and 500%%.';
  end if;
  update products set
    selling_price = greatest(round(selling_price * (1 + p_percent / 100) / v_round) * v_round, 0),
    pack_price = case when pack_price is null then null
                      else greatest(round(pack_price * (1 + p_percent / 100) / v_round) * v_round, 0) end,
    updated_at = now()
  where business_id = p_business_id and is_active
    and (p_category_id is null or category_id = p_category_id);
  get diagnostics v_count = row_count;
  return v_count;
end;
$function$;

-- ===== Supplier bills: when they need to be paid =====
alter table public.purchases add column if not exists due_date date;

create or replace function public.set_purchase_due_date(p_purchase_id uuid, p_due_date date)
 returns void
 language plpgsql
 security definer
 set search_path to 'public'
as $function$
declare v_business_id uuid;
begin
  select business_id into v_business_id from purchases where id = p_purchase_id;
  if v_business_id is null then raise exception 'Purchase not found'; end if;
  if not has_permission(v_business_id, 'purchases', 'add') then
    raise exception 'You do not have permission to change purchases';
  end if;
  update purchases set due_date = p_due_date where id = p_purchase_id;
end;
$function$;
