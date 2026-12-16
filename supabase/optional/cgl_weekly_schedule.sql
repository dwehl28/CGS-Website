begin;

-- Separate from the CGL Sunday entry reminder. The job is inert without both
-- explicit approvals and the dedicated Vault secret. Brisbane is UTC+10.

-- Run separately only when recurring CGL Weekly sending is explicitly approved.
do $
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
