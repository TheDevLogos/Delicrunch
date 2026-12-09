ALTER TABLE profiles ADD COLUMN IF NOT EXISTS coverage_confirmed_at timestamptz;
ALTER TABLE profiles ADD COLUMN IF NOT EXISTS coverage_code text REFERENCES merchant_service_areas(code);
CREATE TABLE flash_campaigns(id bigserial PRIMARY KEY,title text NOT NULL CHECK(length(title) BETWEEN 1 AND 100),slides jsonb NOT NULL CHECK(jsonb_typeof(slides)='array' AND jsonb_array_length(slides) BETWEEN 1 AND 5),audience text NOT NULL CHECK(audience IN('comprador','comercio','all')),starts_at timestamptz NOT NULL,ends_at timestamptz NOT NULL,active boolean NOT NULL DEFAULT true,created_by bigint NOT NULL REFERENCES users(id),created_at timestamptz NOT NULL DEFAULT now(),CHECK(ends_at>starts_at));
CREATE TABLE flash_campaign_views(campaign_id bigint NOT NULL REFERENCES flash_campaigns(id),user_id bigint NOT NULL REFERENCES users(id),dismissed_at timestamptz NOT NULL DEFAULT now(),PRIMARY KEY(campaign_id,user_id));
ALTER TABLE flash_campaigns ENABLE ROW LEVEL SECURITY;ALTER TABLE flash_campaign_views ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON flash_campaigns,flash_campaign_views FROM PUBLIC,anon,authenticated;
GRANT ALL ON flash_campaigns,flash_campaign_views TO service_role;
GRANT USAGE,SELECT ON SEQUENCE flash_campaigns_id_seq TO service_role;
CREATE INDEX flash_campaign_active ON flash_campaigns(starts_at,ends_at) WHERE active;
CREATE OR REPLACE FUNCTION dc_complete_referral(target_user bigint) RETURNS void LANGUAGE plpgsql SECURITY INVOKER SET search_path=public,pg_temp AS $$
DECLARE cfg referral_program%ROWTYPE; reward_id bigint; n integer;
BEGIN
 SELECT * INTO cfg FROM referral_program WHERE id=1;IF NOT FOUND OR cfg.enabled IS NOT TRUE THEN RETURN;END IF;
 PERFORM id FROM users WHERE id=target_user AND rol='comprador' FOR UPDATE;IF NOT FOUND THEN RETURN;END IF;
 SELECT count(*) INTO n FROM referral_attributions WHERE referrer_user_id=target_user AND qualified_at IS NOT NULL;
 IF n<cfg.threshold OR now() >= '2027-02-01 00:00:00-06:00'::timestamptz OR EXISTS(SELECT 1 FROM referral_rewards WHERE referrer_user_id=target_user) THEN RETURN;END IF;
 INSERT INTO user_coupons(user_id,code,name,description,type,value,category,min_purchase,max_discount,expires_at,source,icon,color,funded_by)
 VALUES(target_user,'REFER3_'||target_user,'Deli comparte · $50','Gracias por recomendar a tres clientes que recogieron su primer DeliPack. Financiado por Administración.','fixed',50,'ALL',50,50,timestamp '2027-02-01 06:00:00','referral','people','#8B55B3','admin') RETURNING id INTO reward_id;
 INSERT INTO user_coupons(user_id,code,name,description,type,value,category,min_purchase,max_discount,expires_at,source,icon,color,funded_by) SELECT user_id,'REFER3B_'||target_user,'Deli comparte · $50 · segundo uso',description,type,value,category,min_purchase,max_discount,expires_at,source,icon,color,funded_by FROM user_coupons WHERE id=reward_id;
 INSERT INTO referral_rewards(referrer_user_id,coupon_id) VALUES(target_user,reward_id);
 INSERT INTO notifications(user_id,tipo,titulo,mensaje,data,event_key,push_status) VALUES(target_user,'recompensa','¡Tu equipo rescató! Ganaste $50','Tus tres invitados recogieron su primer DeliPack. Tu cupón ya está en Ofertas y recompensas.',jsonb_build_object('type','referral_reward','couponId',reward_id),'referral-reward:'||target_user,'pending') ON CONFLICT(user_id,event_key) DO NOTHING;
END $$;

-- Two independent, single-use entitlements retain existing payment and subsidy accounting.
UPDATE user_coupons SET expires_at=timestamp '2027-02-01 06:00:00',status=CASE WHEN status='expired' THEN 'active' ELSE status END WHERE source='referral';
INSERT INTO user_coupons(user_id,code,name,description,type,value,category,min_purchase,max_discount,expires_at,source,icon,color,funded_by)
SELECT c.user_id,'REFER3B_'||c.user_id,'Deli comparte · $50 · segundo uso',c.description,c.type,c.value,c.category,c.min_purchase,c.max_discount,c.expires_at,c.source,c.icon,c.color,c.funded_by FROM referral_rewards r JOIN user_coupons c ON c.id=r.coupon_id WHERE NOT EXISTS(SELECT 1 FROM user_coupons b WHERE b.user_id=c.user_id AND b.code='REFER3B_'||c.user_id);
