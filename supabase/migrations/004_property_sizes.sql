-- Store the residential size selected for fixed price quotes.
alter table public.clients add column if not exists property_size text;
alter table public.services add column if not exists property_size text;
alter table public.jobs add column if not exists property_size text;
