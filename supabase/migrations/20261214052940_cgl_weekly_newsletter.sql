begin;

create table public.cgl_weekly_config (
  competition text primary key check (competition ~ '^[a-z][a-z0-9-]{1,50}$'),
  enabled boolean not null default false,
  settings jsonb not null default '{}'::jsonb check (jsonb_typeof(settings) = 'object'),
  updated_by text,
  updated_at timestamptz not null default now()
);
create table public.cgl_weekly_snapshots (
  competition text not null,
  week_start date not null check (extract(isodow from week_start) = 1),
  captured_at timestamptz not null,
  source_synced_at timestamptz not null,
  payload jsonb not null check (jsonb_typeof(payload) = 'object'),
  primary key (competition,week_start),
  check (source_synced_at <= captured_at + interval '1 minute')
);
create table public.cgl_weekly_deliveries (
  competition text not null,
  week_start date not null,
  player_ref text not null check (player_ref ~ '^p_[A-Za-z0-9_-]{24}$'),
  state text not null check (state in ('sending','retry','sent','failed')),
  attempts integer not null check (attempts between 1 and 3),
  claim_id uuid not null,
  first_attempt_at timestamptz not null default now(),
  next_attempt_at timestamptz not null,
  accepted_at timestamptz,
  provider_id text,
  failure_code text,
  primary key (competition,week_start,player_ref),
  foreign key (competition,week_start) references public.cgl_weekly_snapshots(competition,week_start),
  check (state <> 'sent' or (accepted_at is not null and provider_id is not null))
);

alter table public.cgl_weekly_config enable row level security;
alter table public.cgl_weekly_snapshots enable row level security;
alter table public.cgl_weekly_deliveries enable row level security;
revoke all on public.cgl_weekly_config,public.cgl_weekly_snapshots,public.cgl_weekly_deliveries from public,anon,authenticated;
revoke all on public.cgl_weekly_snapshots from service_role;
grant select,insert,update on public.cgl_weekly_config,public.cgl_weekly_deliveries to service_role;
grant select,insert on public.cgl_weekly_snapshots to service_role;

create function public.cgl_claim_weekly_deliveries(p_competition text,p_week date,p_refs text[],p_limit integer default 8)
returns table(player_ref text,claim_id uuid,attempts integer)
language sql security invoker set search_path='' as $$
  with picked as materialized (
    select refs.ref
    from (select distinct unnest(p_refs) as ref) refs
    join public.cgl_weekly_config cfg on cfg.competition=p_competition and cfg.enabled
    join public.cgl_weekly_snapshots s on s.competition=cfg.competition and s.week_start=p_week
    left join public.cgl_weekly_deliveries d
      on d.competition=cfg.competition and d.week_start=p_week and d.player_ref=refs.ref
    where refs.ref ~ '^p_[A-Za-z0-9_-]{24}$'
      and s.captured_at >= now()-interval '2 hours'
      and (d.state is null or (d.state in ('sending','retry') and d.attempts<3
        and d.first_attempt_at>now()-interval '23 hours' and d.next_attempt_at<=now()))
    order by refs.ref limit greatest(1,least(p_limit,10))
  )
  insert into public.cgl_weekly_deliveries as delivery(competition,week_start,player_ref,state,attempts,claim_id,next_attempt_at)
  select p_competition,p_week,ref,'sending',1,gen_random_uuid(),now()+interval '4 minutes' from picked
  on conflict on constraint cgl_weekly_deliveries_pkey do update
    set state='sending',attempts=delivery.attempts+1,claim_id=excluded.claim_id,next_attempt_at=excluded.next_attempt_at
    where delivery.state in ('sending','retry') and delivery.attempts<3 and delivery.next_attempt_at<=now()
      and delivery.first_attempt_at>now()-interval '23 hours'
  returning delivery.player_ref,delivery.claim_id,delivery.attempts;
$$;
revoke all on function public.cgl_claim_weekly_deliveries(text,date,text[],integer) from public,anon,authenticated;
grant execute on function public.cgl_claim_weekly_deliveries(text,date,text[],integer) to service_role;

-- Separate from the CGL Sunday entry reminder. The job is inert without both
-- explicit approvals and the dedicated Vault secret. Brisbane is UTC+10.
do $$
begin
  if to_regnamespace('cron') is not null and to_regnamespace('net') is not null and to_regnamespace('vault') is not null then
    perform cron.schedule('cgl-weekly-sunday-utc', '*/5 14-23 * * 0', $cron$
      select net.http_post(
        url := 'https://crossodoggolf.com/api/cgl/weekly/job',
        headers := jsonb_build_object('Content-Type','application/json','Authorization','Bearer '||decrypted_secret),
        timeout_milliseconds := 65000
      )
      from vault.decrypted_secrets where name='cgl_weekly_job_secret' and length(decrypted_secret)>=32
      and exists(select 1 from public.cgl_weekly_config where competition='summer-swing' and enabled);
    $cron$);
    perform cron.schedule('cgl-weekly-monday-utc', '*/5 0-13 * * 1', $cron$
      select net.http_post(
        url := 'https://crossodoggolf.com/api/cgl/weekly/job',
        headers := jsonb_build_object('Content-Type','application/json','Authorization','Bearer '||decrypted_secret),
        timeout_milliseconds := 65000
      )
      from vault.decrypted_secrets where name='cgl_weekly_job_secret' and length(decrypted_secret)>=32
      and exists(select 1 from public.cgl_weekly_config where competition='summer-swing' and enabled);
    $cron$);
  end if;
end $$;

commit;
