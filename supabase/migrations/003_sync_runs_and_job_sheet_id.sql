-- Sync logging and stable IDs for automated Google Sheet imports.

alter table public.jobs add column if not exists google_row_id text;

create table if not exists public.sync_runs (
  id uuid primary key default gen_random_uuid(),
  source text not null default 'google_sheet',
  status text not null,
  rows_seen integer not null default 0,
  rows_upserted integer not null default 0,
  message text,
  ran_at timestamptz not null default now()
);

alter table public.sync_runs enable row level security;

drop policy if exists "Admin full access" on public.sync_runs;
create policy "Admin full access" on public.sync_runs
  for all to authenticated using (public.is_admin()) with check (public.is_admin());

grant select, insert, update, delete on public.sync_runs to authenticated;

create unique index if not exists clients_google_row_id_uidx
  on public.clients (google_row_id) where google_row_id is not null;
create unique index if not exists services_google_row_id_uidx
  on public.services (google_row_id) where google_row_id is not null;
create unique index if not exists jobs_google_row_id_uidx
  on public.jobs (google_row_id) where google_row_id is not null;