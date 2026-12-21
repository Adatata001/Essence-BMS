-- Store base prices and applied discounts, and retain the client count for sync badges.
alter table public.jobs add column if not exists base_amount numeric(12, 2);
update public.jobs set base_amount = amount where base_amount is null;
alter table public.jobs alter column base_amount set default 0;
alter table public.jobs alter column base_amount set not null;

alter table public.jobs add column if not exists discount_type text not null default 'none';
alter table public.jobs add column if not exists discount_value numeric(12, 2) not null default 0;
alter table public.jobs add column if not exists discount_amount numeric(12, 2) not null default 0;
alter table public.jobs drop constraint if exists jobs_discount_type_check;
alter table public.jobs add constraint jobs_discount_type_check
  check (discount_type in ('none', 'percent', 'fixed'));

alter table public.sync_runs add column if not exists clients_upserted integer not null default 0;
