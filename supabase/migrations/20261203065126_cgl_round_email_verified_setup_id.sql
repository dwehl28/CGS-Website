begin;

-- The worker still has to match the claim's recipient to the confirmed Auth email.
create function public.cgl_round_email_setup_candidate(p_week_id uuid,p_member_id uuid,p_claim_id uuid,p_email text)
returns table(account_id uuid,sgt_setup_id text)
language sql stable security invoker set search_path='' as $$
  select m.account_id,m.sgt_id
  from public.cgl_round_email_deliveries l
  join public.cgl_event_enrolments e using(week_id,member_id)
  join public.cgl_members m on m.id=l.member_id
  where l.week_id=p_week_id and l.member_id=p_member_id and l.claim_id=p_claim_id
    and l.state='sending' and l.next_attempt_at>now()
    and e.state='confirmed' and e.sgt_player_id=m.sgt_id and m.sgt_verified_at is not null
    and m.eligibility='active' and m.account_id is not null and lower(trim(m.email))=lower(trim(p_email))
    and exists (
      select 1 from public.cgl_sgt_link_requests r
      where r.member_id=m.id and r.state='verified' and r.sgt_id=m.sgt_id
        and lower(trim(r.sgt_username))=lower(trim(m.sgt_username))
    );
$$;

revoke all on function public.cgl_round_email_setup_candidate(uuid,uuid,uuid,text) from public,anon,authenticated;
grant execute on function public.cgl_round_email_setup_candidate(uuid,uuid,uuid,text) to service_role;
commit;
