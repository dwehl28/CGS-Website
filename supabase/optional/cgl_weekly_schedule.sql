begin;

-- Separate from the CGL Sunday entry reminder. The job is inert without both
-- explicit approvals and the dedicated Vault secret. Brisbane is UTC+10.

-- Run separately only when recurring CGL Weekly sending is explicitly approved.
do $$
begin
  if to_regnamespace('cron') is not null and to_regnamespace('net') is not null and to_regnamespace('vault') is not null then
    if coalesce(current_setting('cron.timezone',true),'GMT') not in ('UTC','GMT','Etc/UTC') then
      raise exception 'Verify scheduler timezone';
    end if;
    -- Only call the server during the approved window. Multiple invocations
    -- drain one frozen edition; the per-player delivery ledger prevents repeats.
    perform cron.schedule('cgl-weekly-monday-utc', '*/2 2 * * 1', $cron$
      select net.http_post(
        url := 'https://crossodoggolf.com/api/cgl/weekly/job',
        headers := jsonb_build_object('Content-Type','application/json','Authorization','Bearer '||decrypted_secret),
        timeout_milliseconds := 65000
      )
      from vault.decrypted_secrets where name='cgl_weekly_job_secret' and length(decrypted_secret)>=32
      and (now() at time zone 'Australia/Brisbane')::time >= time '12:00'
      and (now() at time zone 'Australia/Brisbane')::time < time '12:55'
      and exists(select 1 from public.cgl_weekly_config where competition='summer-swing' and enabled
        and settings->>'sendAt'='12:00' and (updated_at at time zone 'Australia/Brisbane') <
          date_trunc('day',now() at time zone 'Australia/Brisbane') + interval '12 hours');
    $cron$);
  else
    raise exception 'Requires pg_cron, pg_net and Vault';
  end if;
end $$;

commit;
