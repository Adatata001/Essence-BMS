-- Record each amount collected for a job without replacing its work status.

create table if not exists public.job_payments (
  id uuid primary key default gen_random_uuid(),
  job_id uuid not null references public.jobs(id) on delete cascade,
  amount numeric(12, 2) not null check (amount > 0),
  payment_date date not null default current_date,
  payment_method text not null default 'Other'
    check (payment_method in ('Cash', 'Bank transfer', 'POS', 'Online', 'Other')),
  notes text,
  created_at timestamptz not null default now()
);

create index if not exists job_payments_job_id_idx on public.job_payments(job_id);
create index if not exists job_payments_payment_date_idx on public.job_payments(payment_date desc);

alter table public.job_payments enable row level security;

drop policy if exists "Admin full access" on public.job_payments;
create policy "Admin full access" on public.job_payments
  for all to authenticated using (public.is_admin()) with check (public.is_admin());

grant select, insert, update, delete on public.job_payments to authenticated;

-- Preserve jobs already marked fully paid in the earlier status-only workflow.
insert into public.job_payments (job_id, amount, payment_date, payment_method)
select jobs.id, jobs.amount, jobs.job_date, 'Other'
from public.jobs as jobs
where jobs.status = 'paid'
  and jobs.amount > 0
  and not exists (
    select 1
    from public.job_payments as payments
    where payments.job_id = jobs.id
  );
