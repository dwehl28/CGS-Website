begin;

create table public.cgl_round_email_deliveries (
  week_id uuid not null,
  member_id uuid not null,
  state text not null check (state in ('sending','retry','sent','failed')),
  attempts smallint not null check (attempts between 1 and 3),
  claim_id uuid not null,
  next_attempt_at timestamptz not null,
  first_attempt_at timestamptz not null default now(),
  sent_at timestamptz,
  provider_id text,
  failure_code text,
  primary key (week_id,member_id),
  foreign key (week_id,member_id) references public.cgl_event_enrolments(week_id,member_id) on delete cascade,
  check (state <> 'sent' or (sent_at is not null and provider_id is not null))
);
create index cgl_round_email_recent on public.cgl_round_email_deliveries(first_attempt_at desc);
alter table public.cgl_round_email_deliveries enable row level security;
revoke all on public.cgl_round_email_deliveries from public,anon,authenticated;
grant select,insert,update on public.cgl_round_email_deliveries to service_role;

create function public.cgl_claim_round_emails(p_limit integer default 5,p_now timestamptz default now())
returns setof jsonb language sql security invoker set search_path='' as $$
  with schedule_window as (
    select date_trunc('day',p_now at time zone 'Australia/Brisbane') + interval '18 hours' as scheduled
    where extract(isodow from p_now at time zone 'Australia/Brisbane')=7
  ), due as materialized (
    select w.id as week_id, m.id as member_id, lower(trim(m.email)) as email, m.display_name, m.sgt_username,
      case when m.handicap_status='verified' then m.handicap end as handicap,
      case when d.locked_at<=p_now then d.handicap_at_assignment end as locked_handicap,
      case when d.locked_at<=p_now then d.division end as division,
      w.name as round_name, s.name as season_name, w.phase,w.opens_at,w.closes_at,w.conditions,
      w.config->'verified_play_settings' as settings, e.event_ids,
      case when w.phase='qualification' then
        jsonb_build_array(coalesce(w.config->'course_a','{}'::jsonb)||jsonb_build_object('name',w.course_name))
      else jsonb_build_array(
        coalesce(w.config->'course_a','{}'::jsonb)||jsonb_build_object('name',w.course_name),
        coalesce(w.config->'course_b','{}'::jsonb)||jsonb_build_object('name',w.second_course_name))
      end as courses
    from schedule_window t
    join public.cgl_weeks w on w.opens_at>p_now and w.closes_at>w.opens_at and
      w.opens_at<((t.scheduled+interval '7 days') at time zone 'Australia/Brisbane')
    join public.cgl_seasons s on s.id=w.season_id
    join public.cgl_event_enrolments e on e.week_id=w.id
    join public.cgl_members m on m.id=e.member_id
    left join public.cgl_division_assignments d on d.season_id=s.id and d.member_id=m.id
    left join public.cgl_round_email_deliveries prior on prior.week_id=w.id and prior.member_id=m.id
    where p_now at time zone 'Australia/Brisbane'>=t.scheduled
      and p_now at time zone 'Australia/Brisbane'<t.scheduled+interval '2 hours'
      and s.status in ('registration','published','active') and s.config->'schedule_approved'='true'::jsonb
      and w.status in ('published','open') and w.config->'event_approved'='true'::jsonb
      and w.sgt_tournament_id ~ '^[0-9]+$'
      and (w.config->>'sgt_tournament_b_id' is null or w.config->>'sgt_tournament_b_id' ~ '^[0-9]+$')
      and e.state='confirmed' and e.confirmed_at<=p_now and e.sgt_player_id=m.sgt_id
      and e.event_ids=array_remove(array[w.sgt_tournament_id,w.config->>'sgt_tournament_b_id'],null)
      and m.eligibility='active' and m.sgt_verified_at<=p_now and nullif(trim(m.sgt_username),'') is not null
      and length(trim(m.email)) between 3 and 254
      and trim(m.email) !~* '(\.(invalid|local|test|example)|@example\.(com|net|org))$'
      and coalesce(m.metadata->>'environment','') not in ('sandbox','preview','test')
      and (prior.week_id is null or (
        prior.state in ('sending','retry') and prior.attempts<3 and prior.next_attempt_at<=p_now
        and prior.first_attempt_at>p_now-interval '23 hours'
      ))
    order by w.opens_at,w.id,m.id
    limit greatest(1,least(p_limit,20))
  ), claimed as (
    insert into public.cgl_round_email_deliveries as l(week_id,member_id,state,attempts,claim_id,next_attempt_at,first_attempt_at)
    select week_id,member_id,'sending',1,gen_random_uuid(),p_now+interval '3 minutes',p_now from due
    on conflict(week_id,member_id) do update set state='sending',attempts=l.attempts+1,
      claim_id=excluded.claim_id,next_attempt_at=excluded.next_attempt_at
    where l.state in ('sending','retry') and l.attempts<3 and l.next_attempt_at<=p_now
      and l.first_attempt_at>p_now-interval '23 hours'
    returning week_id,member_id,claim_id,attempts
  )
  select to_jsonb(due)||jsonb_build_object('claim_id',claimed.claim_id,'attempts',claimed.attempts)
  from due join claimed using(week_id,member_id);
$$;

create function public.cgl_round_email_summary()
returns table(week_id uuid, round_name text, sent integer, needs_attention integer, pending integer)
language sql security invoker set search_path='' as $$
  select w.id,w.name,
    count(*) filter(where l.state='sent')::integer,
    count(*) filter(where l.state='failed' or (l.state in ('sending','retry')
      and (l.first_attempt_at<now()-interval '2 hours' or w.opens_at<=now())))::integer,
    count(*) filter(where l.state in ('sending','retry')
      and l.first_attempt_at>=now()-interval '2 hours' and w.opens_at>now())::integer
  from public.cgl_round_email_deliveries l join public.cgl_weeks w on w.id=l.week_id
  where l.first_attempt_at>=now()-interval '30 days'
  group by w.id,w.name order by max(l.first_attempt_at) desc limit 10;
$$;

revoke all on function public.cgl_claim_round_emails(integer,timestamptz),public.cgl_round_email_summary() from public,anon,authenticated;
grant execute on function public.cgl_claim_round_emails(integer,timestamptz),public.cgl_round_email_summary() to service_role;

-- Same UTC scheduler and Vault pattern as the existing CGL SGT sync.
-- With no Vault secret this job makes no HTTP request.
do $$
begin
  if to_regnamespace('cron') is not null and to_regnamespace('net') is not null and to_regnamespace('vault') is not null then
    perform cron.schedule(
      'cgl-round-email-sunday-aest',
      '*/5 8-9 * * 0',
      $cron$
      select net.http_post(
        url := 'https://crossodoggolf.com/api/cgl/round-email',
        headers := jsonb_build_object('Content-Type','application/json','Authorization','Bearer '||decrypted_secret),
        timeout_milliseconds := 65000
      )
      from vault.decrypted_secrets where name='cgl_round_email_job_secret' and length(decrypted_secret)>=32;
      $cron$
    );
  end if;
end $$;
commit;
