-- Independent bridge audit table. Apply only after review.
create table if not exists public.phoenix_lead_bridge (
 lead_id uuid primary key references public.leads(id) on delete restrict,
 status text not null check (status in ('sending','sent','failed','uncertain')),
 requested_by uuid not null,
 pdf_sha256 text not null,
 remote_id text,
 error_code text,
 attempts integer not null default 1 check(attempts>0),
 created_at timestamptz not null default now(),
 updated_at timestamptz not null default now(),
 sent_at timestamptz,
 check (status <> 'sent' or (remote_id is not null and sent_at is not null))
);
alter table public.phoenix_lead_bridge enable row level security;
revoke all on public.phoenix_lead_bridge from public,anon,authenticated;
grant select,insert,update on public.phoenix_lead_bridge to service_role;
comment on table public.phoenix_lead_bridge is 'Server-only delivery ledger; one remote opportunity per source lead.';
