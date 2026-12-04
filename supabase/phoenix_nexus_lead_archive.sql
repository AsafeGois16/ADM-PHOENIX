-- Nexus-only reversible exclusion. No update or delete of source leads.
create table public.phoenix_nexus_lead_archive_events (
 event_id bigint generated always as identity primary key,
 lead_id uuid not null,
 archived boolean not null,
 changed_by uuid not null default auth.uid(),
 changed_at timestamptz not null default clock_timestamp()
);
create index phoenix_nexus_archive_latest_idx on public.phoenix_nexus_lead_archive_events(lead_id,event_id desc);
alter table public.phoenix_nexus_lead_archive_events enable row level security;
revoke all on public.phoenix_nexus_lead_archive_events from public,anon,authenticated;
revoke all on sequence public.phoenix_nexus_lead_archive_events_event_id_seq from public,anon,authenticated;
grant select on public.phoenix_nexus_lead_archive_events to authenticated,service_role;
grant insert(lead_id,archived) on public.phoenix_nexus_lead_archive_events to authenticated;
grant usage on sequence public.phoenix_nexus_lead_archive_events_event_id_seq to authenticated;
create policy nexus_archive_read on public.phoenix_nexus_lead_archive_events for select to authenticated
using ((select auth.uid()) is not null
 and exists (select 1 from public.phoenix_profiles p where p.id=(select auth.uid()) and p.active is true)
 and exists (select 1 from public.leads l where l.id=lead_id));
create policy nexus_archive_gestor_append on public.phoenix_nexus_lead_archive_events for insert to authenticated
with check (changed_by=(select auth.uid())
 and exists (select 1 from public.phoenix_profiles p where p.id=(select auth.uid()) and p.active is true and p.role='gestor')
 and exists (select 1 from public.leads l where l.id=lead_id));
create view public.phoenix_nexus_lead_archive_state with (security_invoker=true) as
 select distinct on (lead_id) lead_id,archived,changed_by,changed_at,event_id
 from public.phoenix_nexus_lead_archive_events
 order by lead_id,event_id desc;
revoke all on public.phoenix_nexus_lead_archive_state from public,anon,authenticated;
grant select on public.phoenix_nexus_lead_archive_state to authenticated,service_role;
comment on table public.phoenix_nexus_lead_archive_events is 'Nexus archive/restore audit only; source leads remain unchanged.';
