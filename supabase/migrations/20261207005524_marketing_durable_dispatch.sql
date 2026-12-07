CREATE EXTENSION IF NOT EXISTS pg_cron;
CREATE EXTENSION IF NOT EXISTS pg_net WITH SCHEMA extensions;
CREATE OR REPLACE FUNCTION public.dc_dispatch_due_marketing() RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path=public,pg_temp AS $$
DECLARE token text; local_now timestamp := now() AT TIME ZONE 'America/Chihuahua';
BEGIN
 IF NOT EXISTS(SELECT 1 FROM marketing_settings s WHERE id=1 AND (
 (s.nearby_enabled AND EXISTS(SELECT 1 FROM pack_geo_campaigns WHERE state IN('active','location') AND next_run_at<=now())) OR
 (s.daily_enabled AND local_now::date BETWEEN s.daily_start AND s.daily_start+29 AND local_now::time BETWEEN s.daily_time AND s.daily_time+interval '15 minutes') OR
 EXISTS(SELECT 1 FROM marketing_delivery_jobs WHERE state='pending' AND expires_at>now()))) THEN RETURN; END IF;
 SELECT decrypted_secret INTO token FROM vault.decrypted_secrets WHERE name='delicrunch_marketing_job_token' LIMIT 1;
 IF token IS NULL THEN RETURN; END IF;
 PERFORM net.http_post(url:='https://delicrunch.onrender.com/api/marketing/job',headers:=jsonb_build_object('Content-Type','application/json','Authorization','Bearer '||token),body:='{}'::jsonb,timeout_milliseconds:=60000);
END $$;
REVOKE ALL ON FUNCTION public.dc_dispatch_due_marketing() FROM PUBLIC,anon,authenticated;
SELECT cron.schedule('delicrunch-marketing-dispatch','* * * * *','SELECT public.dc_dispatch_due_marketing()');
