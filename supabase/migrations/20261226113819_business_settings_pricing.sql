-- Keep residential pricing editable from the app and available to sheet sync.
create table if not exists public.business_settings (
  id text primary key check (id = 'default'),
  residential_prices jsonb not null default '{
    "Deep Cleaning": {
      "Single room": 35000,
      "Self-contain / Studio": 40000,
      "1-bedroom flat": 50000,
      "2-bedroom flat": 80000,
      "3-bedroom flat": 120000,
      "4-bedroom flat": 150000,
      "5-bedroom flat": 180000,
      "6-bedroom flat": 210000
    },
    "Standard Cleaning": {
      "Single room": 15000,
      "Self-contain / Studio": 20000,
      "1-bedroom flat": 30000,
      "2-bedroom flat": 60000,
      "3-bedroom flat": 90000,
      "4-bedroom flat": 120000,
      "5-bedroom flat": 150000,
      "6-bedroom flat": 180000
    },
    "Move-in / Move-out Cleaning": {
      "Single room": 40000,
      "Self-contain / Studio": 45000,
      "1-bedroom flat": 55000,
      "2-bedroom flat": 85000,
      "3-bedroom flat": 125000,
      "4-bedroom flat": 155000,
      "5-bedroom flat": 185000,
      "6-bedroom flat": 215000
    }
  }'::jsonb,
  updated_at timestamptz not null default now()
);

insert into public.business_settings (id) values ('default') on conflict (id) do nothing;

alter table public.business_settings enable row level security;
drop policy if exists "Admin full access" on public.business_settings;
create policy "Admin full access" on public.business_settings
  for all to authenticated using (public.is_admin()) with check (public.is_admin());
grant select, insert, update on public.business_settings to authenticated;
