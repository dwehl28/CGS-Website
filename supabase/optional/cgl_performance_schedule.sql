-- Optional. Install only after migration, baseline and explicit approval.
select cron.schedule('cgl-performance-queue','*/2 * * * *',$task$
  select net.http_post(
    url := 'https://crossodoggolf.com/api/cgl/reports/job',
    headers := jsonb_build_object('Content-Type','application/json','Authorization','Bearer '||decrypted_secret),
    timeout_milliseconds := 65000
  )
  from vault.decrypted_secrets
  where name='cgl_report_job_secret' and length(decrypted_secret)>=32;
$task$);
