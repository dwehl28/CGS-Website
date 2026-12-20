
-- No activation, contacts, cron or mail side effects. Work is claimed with a
-- compare-and-set UPDATE: only one worker can take a particular revision.
create table public.cgl_report_contacts (
  id uuid primary key default gen_random_uuid(),
  tour text not null, player_ref text not null, recipient_hash text not null,
  member_id uuid references public.cgl_members(id),
  entered_at timestamptz not null, verified_by text not null, verified_at timestamptz not null default now(),
  opted_at timestamptz, disabled_at timestamptz, unique(tour, player_ref)
);
create index cgl_report_owners on public.cgl_report_contacts(member_id);
create table public.cgl_report_interest (
  checkout_id uuid primary key, requested_at timestamptz not null default now()
);
create table public.cgl_report_baselines (
  tour text primary key, started_at timestamptz not null default now()
);
create table public.cgl_report_suppressions (
  recipient_hash text primary key, reason text not null, created_at timestamptz not null default now()
);
create table public.cgl_round_reports (
  id uuid primary key default gen_random_uuid(),
  tour text not null, player_ref text not null, logical_round text not null,
  kind text not null default 'original' check(kind in ('original','correction','resend')),
  edition text not null default 'original', revision text not null,
  payload jsonb not null, state text not null check(state in
    ('baseline','held','ready','sending','retry','unknown','failed','accepted','delivered','bounced','complained','suppressed')),
  reason text, recipient_hash text, attempts integer not null default 0,
  authorised_by text, backfill boolean not null default false, due timestamptz not null default now(), updated_at timestamptz not null default now(),
  provider_id text unique, created_at timestamptz not null default now(),
  check(kind <> 'original' or edition='original'),
  unique(tour,player_ref,logical_round,kind,edition)
);
create index cgl_reports_due on public.cgl_round_reports(state,due);
create unique index cgl_original_round on public.cgl_round_reports(tour,player_ref,logical_round) where kind='original';
create table public.cgl_report_log (
  id bigint generated always as identity primary key, entity text not null, record_id uuid not null,
  changed_at timestamptz not null default now(), detail jsonb not null
);
create function public.cgl_report_audit() returns trigger language plpgsql set search_path='' as $$
begin
  insert into public.cgl_report_log(entity,record_id,detail)
    values(tg_table_name,new.id,to_jsonb(new)-'payload'-'recipient_hash');
  return new;
end $$;
create trigger report_transitions after insert or update on public.cgl_round_reports
  for each row execute function public.cgl_report_audit();
create trigger report_consent after insert or update on public.cgl_report_contacts
  for each row execute function public.cgl_report_audit();

-- Keep changed scorecards only, not the roster, registrations or whole feed.
create table public.cgl_score_revisions (
  id bigint generated always as identity primary key, club text not null, tour text not null,
  tournament text not null, observed_at timestamptz not null default now(), source_time text, card jsonb not null
);
create index cgl_revision_lookup on public.cgl_score_revisions(club,tour,tournament,observed_at desc);
create function public.cgl_trace_score_changes() returns trigger language plpgsql set search_path='' as $$
begin
  if jsonb_typeof(new.scorecards)='array' and exists (select from public.cgl_report_baselines where tour=new.sgt_tour_id::text) then
    insert into public.cgl_score_revisions(club,tour,tournament,source_time,card)
    select new.club_slug,new.sgt_tour_id,new.sgt_tournament_id,new.raw#>>'{cgl_scores,source}',item
    from (select value as item from jsonb_array_elements(new.scorecards)
          except select value from jsonb_array_elements(case when tg_op='UPDATE' and jsonb_typeof(old.scorecards)='array' then old.scorecards else '[]'::jsonb end)) diff;
  end if;
  return new;
end $$;
create trigger cgl_trace_scores after insert or update of scorecards on public.cgl_sgt_tournaments
  for each row execute function public.cgl_trace_score_changes();
create table public.cgl_position_history (
  tour text not null, bucket timestamptz not null, captured timestamptz not null, positions jsonb not null,
  primary key(tour,bucket)
);
do $$
declare name text;
begin
  foreach name in array array['cgl_report_contacts','cgl_report_baselines','cgl_report_interest','cgl_report_suppressions','cgl_round_reports','cgl_report_log','cgl_score_revisions','cgl_position_history'] loop
    execute format('alter table public.%I enable row level security', name);
    execute format('revoke all on public.%I from public, anon, authenticated', name);
    execute format('grant select,insert,update on public.%I to service_role',name);
  end loop;
end $$;
revoke all on function public.cgl_report_audit(),public.cgl_trace_score_changes() from public,anon,authenticated;
grant usage on sequence public.cgl_report_log_id_seq,public.cgl_score_revisions_id_seq to service_role;
