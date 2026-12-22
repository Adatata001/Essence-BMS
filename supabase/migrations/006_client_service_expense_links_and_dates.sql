-- Link service and expense records to clients and sort manual records by their business dates.

alter table public.clients
  add column if not exists client_date date not null default current_date;

alter table public.services
  add column if not exists client_id uuid references public.clients(id) on delete set null,
  add column if not exists service_date date not null default current_date;

alter table public.expenses
  add column if not exists client_id uuid references public.clients(id) on delete set null;

update public.clients
set client_date = created_at::date
where client_date = current_date;

update public.services
set service_date = created_at::date
where service_date = current_date;

create index if not exists clients_client_date_idx on public.clients(client_date desc);
create index if not exists services_service_date_idx on public.services(service_date desc);
create index if not exists services_client_id_idx on public.services(client_id);
create index if not exists expenses_client_id_idx on public.expenses(client_id);
