ALTER TABLE public.checkout_sessions ADD COLUMN IF NOT EXISTS paid_at timestamptz;
ALTER TABLE public.products ADD COLUMN IF NOT EXISTS published_at timestamptz NOT NULL DEFAULT NOW();
ALTER TABLE public.products ADD COLUMN IF NOT EXISTS promotion_notified_at timestamptz;
-- Existing listings are not retroactively broadcast when the feature is installed.
UPDATE public.products SET published_at=created_at,promotion_notified_at=NOW() WHERE created_at<NOW()-interval '1 minute' AND promotion_notified_at IS NULL;
CREATE TABLE IF NOT EXISTS public.notification_automation_settings(key text PRIMARY KEY,enabled boolean NOT NULL DEFAULT true,updated_at timestamptz NOT NULL DEFAULT NOW());
INSERT INTO public.notification_automation_settings(key,enabled) VALUES('unclaimed_products',true) ON CONFLICT(key) DO NOTHING;
ALTER TABLE public.notification_automation_settings ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.notification_automation_settings FROM PUBLIC,anon,authenticated;
GRANT ALL ON public.notification_automation_settings TO service_role;
CREATE OR REPLACE FUNCTION public.track_pack_publication() RETURNS trigger LANGUAGE plpgsql SECURITY INVOKER SET search_path=public,pg_temp AS $$ BEGIN
 IF NEW.activo=true AND OLD.activo=false THEN NEW.published_at=NOW();NEW.promotion_notified_at=NULL;END IF;RETURN NEW;END $$;
DROP TRIGGER IF EXISTS track_pack_publication ON public.products;
CREATE TRIGGER track_pack_publication BEFORE UPDATE OF activo ON public.products FOR EACH ROW EXECUTE FUNCTION public.track_pack_publication();
REVOKE ALL ON FUNCTION public.track_pack_publication() FROM PUBLIC,anon,authenticated;

CREATE INDEX IF NOT EXISTS products_pending_promotion ON public.products(published_at) WHERE activo=true AND promotion_notified_at IS NULL;
