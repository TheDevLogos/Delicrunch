BEGIN;
ALTER TABLE stores ADD COLUMN IF NOT EXISTS etiquetas text[] NOT NULL DEFAULT '{}';
ALTER TABLE profiles ADD COLUMN IF NOT EXISTS business_gps_enabled boolean NOT NULL DEFAULT false;
ALTER TABLE products ADD COLUMN IF NOT EXISTS peso_estimado_kg numeric CHECK(peso_estimado_kg>0 AND peso_estimado_kg<=20);
ALTER TABLE orders ADD COLUMN IF NOT EXISTS flash_deal boolean NOT NULL DEFAULT false;
ALTER TABLE orders ADD COLUMN IF NOT EXISTS flash_campaign_id bigint;
ALTER TABLE orders ADD COLUMN IF NOT EXISTS xp_preview jsonb;
ALTER TABLE order_items ADD COLUMN IF NOT EXISTS impact_snapshot jsonb;
COMMIT;
