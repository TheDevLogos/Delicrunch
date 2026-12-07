BEGIN;
ALTER TABLE orders ADD COLUMN IF NOT EXISTS ready_eta timestamptz;
ALTER TABLE orders ADD COLUMN IF NOT EXISTS eta_version integer NOT NULL DEFAULT 0;
ALTER TABLE orders ADD COLUMN IF NOT EXISTS eta_accepted_version integer NOT NULL DEFAULT 0;
ALTER TABLE orders ADD COLUMN IF NOT EXISTS merchant_archived_at timestamptz;
ALTER TABLE orders ADD COLUMN IF NOT EXISTS terminal_at timestamptz;
ALTER TABLE orders ADD COLUMN IF NOT EXISTS admin_coupon_funding numeric NOT NULL DEFAULT 0 CHECK(admin_coupon_funding>=0);
ALTER TABLE user_coupons ADD COLUMN IF NOT EXISTS funded_by text NOT NULL DEFAULT 'admin';
ALTER TABLE coupon_definitions ADD COLUMN IF NOT EXISTS funded_by text NOT NULL DEFAULT 'admin';
UPDATE orders SET terminal_at=COALESCE(fecha_recogida_real,updated_at,created_at) WHERE estado IN('recogido','cancelado') AND terminal_at IS NULL;
CREATE TABLE IF NOT EXISTS order_messages(id bigserial PRIMARY KEY,order_id bigint NOT NULL REFERENCES orders(id) ON DELETE CASCADE,sender_id bigint NOT NULL REFERENCES users(id),body text NOT NULL CHECK(length(body) BETWEEN 1 AND 1000),request_key text NOT NULL,created_at timestamptz NOT NULL DEFAULT now(),UNIQUE(order_id,sender_id,request_key));
CREATE INDEX IF NOT EXISTS order_messages_page ON order_messages(order_id,id);
CREATE TABLE IF NOT EXISTS referral_program(id integer PRIMARY KEY CHECK(id=1),enabled boolean NOT NULL DEFAULT true,reward_amount numeric NOT NULL DEFAULT 50 CHECK(reward_amount=50),threshold integer NOT NULL DEFAULT 3 CHECK(threshold=3),valid_days integer DEFAULT 10 CHECK(valid_days BETWEEN 1 AND 3650));
INSERT INTO referral_program(id) VALUES(1) ON CONFLICT DO NOTHING;
CREATE TABLE IF NOT EXISTS referral_codes(user_id bigint PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,code text NOT NULL UNIQUE CHECK(code ~ '^DELI-[A-F0-9]{8}$'),created_at timestamptz NOT NULL DEFAULT now());
CREATE TABLE IF NOT EXISTS customer_acquisition(user_id bigint PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,source text NOT NULL CHECK(source IN('facebook','instagram','referral','other')),created_at timestamptz NOT NULL DEFAULT now());
CREATE TABLE IF NOT EXISTS referral_attributions(referred_user_id bigint PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,referrer_user_id bigint NOT NULL REFERENCES users(id) ON DELETE CASCADE,qualified_order_id bigint UNIQUE REFERENCES orders(id),qualified_at timestamptz,created_at timestamptz NOT NULL DEFAULT now(),CHECK(referred_user_id<>referrer_user_id));
CREATE INDEX IF NOT EXISTS referral_progress ON referral_attributions(referrer_user_id,qualified_at);
CREATE TABLE IF NOT EXISTS referral_rewards(referrer_user_id bigint PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,coupon_id bigint NOT NULL REFERENCES user_coupons(id),created_at timestamptz NOT NULL DEFAULT now());
CREATE TABLE IF NOT EXISTS coupon_subsidies(order_id bigint PRIMARY KEY REFERENCES orders(id),store_id bigint NOT NULL REFERENCES stores(id),coupon_id bigint REFERENCES user_coupons(id),amount numeric NOT NULL CHECK(amount>0),merchant_due numeric NOT NULL CHECK(merchant_due>=0),paid_amount numeric NOT NULL DEFAULT 0 CHECK(paid_amount>=0),state text NOT NULL DEFAULT 'reserved' CHECK(state IN('reserved','earned','reversed')),created_at timestamptz NOT NULL DEFAULT now(),updated_at timestamptz NOT NULL DEFAULT now());
CREATE INDEX IF NOT EXISTS coupon_subsidies_store_state ON coupon_subsidies(store_id,state);
CREATE INDEX IF NOT EXISTS coupon_subsidies_recent ON coupon_subsidies(created_at DESC);
CREATE TABLE IF NOT EXISTS coupon_subsidy_settlements(id bigserial PRIMARY KEY,order_id bigint NOT NULL REFERENCES coupon_subsidies(order_id),amount numeric NOT NULL CHECK(amount>0),reference text NOT NULL UNIQUE,recorded_by bigint NOT NULL REFERENCES users(id),created_at timestamptz NOT NULL DEFAULT now());
CREATE UNIQUE INDEX IF NOT EXISTS review_order_once ON reviews(order_id,user_id) WHERE order_id IS NOT NULL;
CREATE OR REPLACE FUNCTION dc_order_terminal_time() RETURNS trigger LANGUAGE plpgsql SECURITY INVOKER SET search_path=public,pg_temp AS $$ BEGIN IF NEW.estado IN('recogido','cancelado') AND OLD.estado IS DISTINCT FROM NEW.estado THEN NEW.terminal_at=now();END IF;RETURN NEW;END $$;
DROP TRIGGER IF EXISTS dc_order_terminal_time ON orders;
CREATE TRIGGER dc_order_terminal_time BEFORE UPDATE OF estado ON orders FOR EACH ROW EXECUTE FUNCTION dc_order_terminal_time();
CREATE OR REPLACE FUNCTION dc_complete_referral(target_user bigint) RETURNS void LANGUAGE plpgsql SECURITY INVOKER SET search_path=public,pg_temp AS $$
DECLARE cfg referral_program%ROWTYPE; reward_id bigint; n integer;
BEGIN
 SELECT * INTO cfg FROM referral_program WHERE id=1;IF NOT FOUND OR cfg.enabled IS NOT TRUE THEN RETURN;END IF;
 PERFORM id FROM users WHERE id=target_user AND rol='comprador' FOR UPDATE;IF NOT FOUND THEN RETURN;END IF;
 SELECT count(*) INTO n FROM referral_attributions WHERE referrer_user_id=target_user AND qualified_at IS NOT NULL;
 IF n<cfg.threshold OR EXISTS(SELECT 1 FROM referral_rewards WHERE referrer_user_id=target_user) THEN RETURN;END IF;
 INSERT INTO user_coupons(user_id,code,name,description,type,value,category,min_purchase,max_discount,expires_at,source,icon,color,funded_by)
 VALUES(target_user,'REFER3_'||target_user,'Deli comparte · $50','Gracias por recomendar a tres clientes que recogieron su primer DeliPack. Financiado por Administración.','fixed',50,'ALL',50,50,CASE WHEN cfg.valid_days IS NULL THEN '2099-12-31 23:59:59'::timestamp ELSE (now()+make_interval(days=>cfg.valid_days))::timestamp END,'referral','people','#8B55B3','admin') RETURNING id INTO reward_id;
 INSERT INTO referral_rewards(referrer_user_id,coupon_id) VALUES(target_user,reward_id);
 INSERT INTO notifications(user_id,tipo,titulo,mensaje,data,event_key,push_status) VALUES(target_user,'recompensa','¡Tu equipo rescató! Ganaste $50','Tus tres invitados recogieron su primer DeliPack. Tu cupón ya está en Ofertas y recompensas.',jsonb_build_object('type','referral_reward','couponId',reward_id),'referral-reward:'||target_user,'pending') ON CONFLICT(user_id,event_key) DO NOTHING;
END $$;
CREATE OR REPLACE FUNCTION dc_order_reward_lifecycle() RETURNS trigger LANGUAGE plpgsql SECURITY INVOKER SET search_path=public,pg_temp AS $$
DECLARE inviter bigint;
BEGIN
 IF NEW.estado='recogido' AND OLD.estado IS DISTINCT FROM NEW.estado AND (NEW.metodo_pago='efectivo' OR NEW.dc_payment_state='paid') THEN
 UPDATE coupon_subsidies SET state='earned',updated_at=now() WHERE order_id=NEW.id AND state='reserved';
 INSERT INTO notifications(user_id,tipo,titulo,mensaje,data,event_key,push_status) SELECT u.id,'recompensa','Compensación de promoción pendiente','El pedido DC-'||NEW.id||' fue recogido con un cupón de Administración. Revisa el saldo por liquidar al comercio.',jsonb_build_object('type','admin_subsidy','orderId',NEW.id),'admin-subsidy:'||NEW.id,'pending' FROM users u WHERE u.rol='admin' AND EXISTS(SELECT 1 FROM coupon_subsidies WHERE order_id=NEW.id AND state='earned' AND merchant_due>paid_amount) ON CONFLICT(user_id,event_key) DO NOTHING;
 UPDATE referral_attributions SET qualified_order_id=NEW.id,qualified_at=now() WHERE referred_user_id=NEW.user_id AND qualified_at IS NULL RETURNING referrer_user_id INTO inviter;
 IF inviter IS NOT NULL THEN PERFORM dc_complete_referral(inviter);END IF;
 INSERT INTO notifications(user_id,tipo,titulo,mensaje,data,event_key,push_status) VALUES(NEW.user_id,'resena','¿Qué tal tu DeliPack?','Tu recogida está confirmada. Califica el producto y comparte tu experiencia.',jsonb_build_object('type','review_request','orderId',NEW.id),'review-request:'||NEW.id,'pending') ON CONFLICT(user_id,event_key) DO NOTHING;
 END IF;
 IF NEW.estado='cancelado' OR NEW.dc_payment_state IN('refunded','charged_back') THEN UPDATE coupon_subsidies SET state='reversed',updated_at=now() WHERE order_id=NEW.id;END IF;
 RETURN NEW;
END $$;
DROP TRIGGER IF EXISTS dc_order_reward_lifecycle ON orders;
CREATE TRIGGER dc_order_reward_lifecycle AFTER UPDATE OF estado,dc_payment_state ON orders FOR EACH ROW EXECUTE FUNCTION dc_order_reward_lifecycle();
ALTER TABLE order_messages ENABLE ROW LEVEL SECURITY;
ALTER TABLE referral_program ENABLE ROW LEVEL SECURITY;
ALTER TABLE referral_codes ENABLE ROW LEVEL SECURITY;
ALTER TABLE customer_acquisition ENABLE ROW LEVEL SECURITY;
ALTER TABLE referral_attributions ENABLE ROW LEVEL SECURITY;
ALTER TABLE referral_rewards ENABLE ROW LEVEL SECURITY;
ALTER TABLE coupon_subsidies ENABLE ROW LEVEL SECURITY;
ALTER TABLE coupon_subsidy_settlements ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON order_messages,referral_program,referral_codes,customer_acquisition,referral_attributions,referral_rewards,coupon_subsidies,coupon_subsidy_settlements FROM PUBLIC,anon,authenticated;
GRANT ALL ON order_messages,referral_program,referral_codes,customer_acquisition,referral_attributions,referral_rewards,coupon_subsidies,coupon_subsidy_settlements TO service_role;
GRANT USAGE,SELECT ON SEQUENCE order_messages_id_seq,coupon_subsidy_settlements_id_seq TO service_role;
REVOKE ALL ON FUNCTION dc_order_terminal_time(),dc_complete_referral(bigint),dc_order_reward_lifecycle() FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION dc_complete_referral(bigint) TO service_role;
COMMIT;
CREATE OR REPLACE FUNCTION public.dc_dispatch_due_marketing() RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path=public,pg_temp AS $$
DECLARE token text; local_now timestamp := now() AT TIME ZONE 'America/Chihuahua';
BEGIN
 DELETE FROM client_notification_locations WHERE source='gps' AND received_at<now()-interval '24 hours';
 IF NOT (EXISTS(SELECT 1 FROM marketing_settings s WHERE id=1 AND ((s.nearby_enabled AND EXISTS(SELECT 1 FROM pack_geo_campaigns WHERE state IN('active','location') AND next_run_at<=now())) OR (s.daily_enabled AND local_now::date BETWEEN s.daily_start AND s.daily_start+29 AND local_now::time BETWEEN s.daily_time AND s.daily_time+interval '15 minutes') OR EXISTS(SELECT 1 FROM marketing_delivery_jobs WHERE state='pending' AND expires_at>now())))
 OR EXISTS(SELECT 1 FROM notifications WHERE COALESCE(data->>'deliveryOwner','legacy')<>'marketing_v2' AND push_status IN('pending','sending') AND visible_at<=now() AND push_attempts<4 AND (push_updated_at IS NULL OR push_updated_at<now()-interval '2 minutes'))
 OR EXISTS(SELECT 1 FROM checkout_sessions s JOIN orders o ON o.id=s.order_id WHERE s.expires_at<=now() AND o.estado='pendiente' AND o.dc_payment_state='pending')) THEN RETURN;END IF;
 SELECT decrypted_secret INTO token FROM vault.decrypted_secrets WHERE name='delicrunch_marketing_job_token' LIMIT 1;
 IF token IS NULL THEN RETURN; END IF;
 PERFORM net.http_post(url:='https://delicrunch.onrender.com/api/marketing/job',headers:=jsonb_build_object('Content-Type','application/json','Authorization','Bearer '||token),body:='{}'::jsonb,timeout_milliseconds:=60000);
END $$;
REVOKE ALL ON FUNCTION public.dc_dispatch_due_marketing() FROM PUBLIC,anon,authenticated;
