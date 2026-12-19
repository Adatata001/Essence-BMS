-- Essence Cleaning Services BMS: initial schema, admin guard, and RLS.

create or replace function public.is_admin()
returns boolean
language sql
stable
security definer
set search_path = public, pg_temp
as $$
  select lower(coalesce(auth.jwt() ->> 'email', '')) = 'udehjudith714@gmail.com';
$$;

create table if not exists public.clients (
  id uuid primary key default gen_random_uuid(),
  full_name text not null,
  phone text,
  email text,
  address text,
  cleaning_type text,
  property_type text,
  notes text,
  source text not null default 'manual' check (source in ('manual', 'sheet')),
  google_row_id text,
  created_at timestamptz not null default now()
);

create table if not exists public.services (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  description text,
  price numeric(12, 2) not null default 0,
  duration text,
  cleaning_type text,
  property_type text,
  source text not null default 'manual' check (source in ('manual', 'sheet')),
  google_row_id text,
  created_at timestamptz not null default now()
);

create table if not exists public.jobs (
  id uuid primary key default gen_random_uuid(),
  client_id uuid references public.clients(id) on delete set null,
  client_name text not null,
  service_id uuid references public.services(id) on delete set null,
  service_name text not null,
  amount numeric(12, 2) not null default 0,
  job_date date not null default current_date,
  status text not null default 'pending' check (status in ('pending', 'completed', 'rejected', 'paid')),
  cleaning_type text,
  property_type text,
  notes text,
  created_at timestamptz not null default now()
);

create table if not exists public.expenses (
  id uuid primary key default gen_random_uuid(),
  category text not null,
  amount numeric(12, 2) not null default 0,
  expense_date date not null default current_date,
  notes text,
  created_at timestamptz not null default now()
);

create table if not exists public.staff (
  id uuid primary key default gen_random_uuid(),
  full_name text not null,
  role text,
  phone text,
  email text,
  employment_type text,
  salary_amount numeric(12, 2) not null default 0,
  pay_frequency text not null default 'monthly' check (pay_frequency in ('weekly', 'monthly', 'per_job')),
  start_date date not null default current_date,
  active boolean not null default true,
  created_at timestamptz not null default now()
);

create table if not exists public.salary_payments (
  id uuid primary key default gen_random_uuid(),
  staff_id uuid not null references public.staff(id) on delete cascade,
  amount numeric(12, 2) not null default 0,
  payment_date date not null default current_date,
  period_label text,
  notes text,
  created_at timestamptz not null default now()
);

create index if not exists jobs_job_date_idx on public.jobs(job_date desc);
create index if not exists expenses_expense_date_idx on public.expenses(expense_date desc);
create index if not exists salary_payments_staff_id_idx on public.salary_payments(staff_id);
create index if not exists salary_payments_payment_date_idx on public.salary_payments(payment_date desc);

alter table public.clients enable row level security;
alter table public.services enable row level security;
alter table public.jobs enable row level security;
alter table public.expenses enable row level security;
alter table public.staff enable row level security;
alter table public.salary_payments enable row level security;

drop policy if exists "Admin full access" on public.clients;
drop policy if exists "Admin full access" on public.services;
drop policy if exists "Admin full access" on public.jobs;
drop policy if exists "Admin full access" on public.expenses;
drop policy if exists "Admin full access" on public.staff;
drop policy if exists "Admin full access" on public.salary_payments;

create policy "Admin full access" on public.clients
  for all to authenticated using (public.is_admin()) with check (public.is_admin());
create policy "Admin full access" on public.services
  for all to authenticated using (public.is_admin()) with check (public.is_admin());
create policy "Admin full access" on public.jobs
  for all to authenticated using (public.is_admin()) with check (public.is_admin());
create policy "Admin full access" on public.expenses
  for all to authenticated using (public.is_admin()) with check (public.is_admin());
create policy "Admin full access" on public.staff
  for all to authenticated using (public.is_admin()) with check (public.is_admin());
create policy "Admin full access" on public.salary_payments
  for all to authenticated using (public.is_admin()) with check (public.is_admin());

grant usage on schema public to authenticated;
grant select, insert, update, delete on public.clients to authenticated;
grant select, insert, update, delete on public.services to authenticated;
grant select, insert, update, delete on public.jobs to authenticated;
grant select, insert, update, delete on public.expenses to authenticated;
grant select, insert, update, delete on public.staff to authenticated;
grant select, insert, update, delete on public.salary_payments to authenticated;

alter default privileges in schema public grant select, insert, update, delete on tables to authenticated;

-- Only the configured admin email may be created, and only one auth account may exist.
create or replace function public.enforce_single_admin_auth()
returns trigger
language plpgsql
security definer
set search_path = pg_catalog, public
as $$
begin
  if lower(coalesce(new.email, '')) <> 'udehjudith714@gmail.com' then
    raise exception 'Only udehjudith714@gmail.com can be registered';
  end if;

  if exists (select 1 from auth.users) then
    raise exception 'This system allows only one account';
  end if;

  return new;
end;
$$;

drop trigger if exists enforce_single_admin_auth on auth.users;
create trigger enforce_single_admin_auth
  before insert on auth.users
  for each row execute function public.enforce_single_admin_auth();
