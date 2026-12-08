-- Run once in a NEW Supabase project SQL editor. No public table or storage access.
begin;
create table public.quote_requests (
 id uuid primary key, created_at timestamptz not null default now(), received_at timestamptz,
 status text not null default 'uploading' check(status in ('uploading','new','consulting','quoted','contracted','closed')),
 ticket_hash text not null, data jsonb not null, files jsonb not null default '[]',
 completed_at timestamptz, purge_at timestamptz,
 alert_state text not null default 'waiting' check(alert_state in ('waiting','sending','accepted','delivered','failed','uncertain','partial')),
 reviewed_at timestamptz, admin_note text not null default '', admin_note_at timestamptz, alert_channels jsonb not null default '{}',
 alert_at timestamptz, alert_ref text, alert_attempts int not null default 0
);
create index quote_status_created_idx on public.quote_requests(status,created_at);
create index quote_purge_idx on public.quote_requests(purge_at);
create table public.quote_push_subscriptions (id text primary key, subscription jsonb not null);
alter table public.quote_push_subscriptions enable row level security;
revoke all on public.quote_push_subscriptions from public,anon,authenticated;
grant all on public.quote_push_subscriptions to service_role;
create table public.quote_limits (key text primary key, n int not null, expires timestamptz not null);
create table public.quote_audit (id bigint generated always as identity primary key, occurred_at timestamptz not null default now(), action text not null, quote_id uuid);
alter table public.quote_requests enable row level security;
alter table public.quote_limits enable row level security;
alter table public.quote_audit enable row level security;
revoke all on public.quote_requests,public.quote_limits,public.quote_audit from public,anon,authenticated;
grant all on public.quote_requests,public.quote_limits,public.quote_audit to service_role;
grant usage,select on sequence public.quote_audit_id_seq to service_role;
-- No client policies. Server service-role only.
create or replace function public.quote_limit(k text, cap int, seconds int) returns boolean language plpgsql security definer set search_path='' as $$
declare c int;
begin
 insert into public.quote_limits as l(key,n,expires) values(k,1,now()+make_interval(secs=>seconds))
 on conflict(key) do update set n=case when l.expires<=now() then 1 else l.n+1 end, expires=case when l.expires<=now() then now()+make_interval(secs=>seconds) else l.expires end
 returning n into c;
 return c<=cap;
end; $$;
revoke all on function public.quote_limit(text,int,int) from public,anon,authenticated;
grant execute on function public.quote_limit(text,int,int) to service_role;
insert into storage.buckets(id,name,public,file_size_limit,allowed_mime_types)
values('private-quotes','private-quotes',false,5242880,array['image/jpeg','image/png','image/webp','image/heic','image/heif','application/pdf'])
on conflict(id) do update set public=false,file_size_limit=5242880,allowed_mime_types=excluded.allowed_mime_types;
commit;
