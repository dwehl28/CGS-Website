-- Use the SGT importer's existing change log. The database checks for work
-- every two minutes; no extra SGT calls or constant idle Vercel invocations.
select cron.schedule('cgl-performance-queue','*/2 * * * *',$task$
  select net.http_post(
    url := 'https://crossodoggolf.com/api/cgl/reports/job',
    headers := jsonb_build_object('Content-Type','application/json','Authorization','Bearer '||decrypted_secret),
    timeout_milliseconds := 65000
  )
  from vault.decrypted_secrets
  where name='cgl_report_job_secret' and length(decrypted_secret)>=32
    and exists (select from public.cgl_report_baselines where tour='4357')
    and (
      exists (select from public.cgl_round_reports where tour='4357'
        and ((state in ('ready','retry','held') and due<=now())
          or (state='sending' and updated_at<now()-interval '5 minutes')))
      or exists (select from public.cgl_score_revisions where club='CGSBunker' and tour='4357'
        and observed_at>=now()-interval '5 minutes')
      or (extract(minute from now())=4 and exists (
        select from public.cgl_sgt_tournaments where club_slug='CGSBunker' and sgt_tour_id=4357
          and end_date >= (now() at time zone 'Australia/Brisbane')::date - 1))
    );
$task$);
