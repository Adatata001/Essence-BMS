-- Updates for Google Form responses, cleaning categories, and rejected jobs.

alter table public.clients add column if not exists cleaning_type text;
alter table public.clients add column if not exists property_type text;

alter table public.services add column if not exists cleaning_type text;
alter table public.services add column if not exists property_type text;

alter table public.jobs add column if not exists cleaning_type text;
alter table public.jobs add column if not exists property_type text;

alter table public.jobs drop constraint if exists jobs_status_check;
alter table public.jobs add constraint jobs_status_check
  check (status in ('pending', 'completed', 'rejected', 'paid'));
