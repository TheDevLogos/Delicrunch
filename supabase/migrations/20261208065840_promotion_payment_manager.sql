-- Preserve the calculation used at checkout, separately from provider reconciliation.
ALTER TABLE coupon_subsidies ADD COLUMN pricing_snapshot jsonb NOT NULL DEFAULT '{}'::jsonb;
ALTER TABLE coupon_subsidies ADD COLUMN recognized_at timestamptz;
ALTER TABLE coupon_subsidies ADD COLUMN mp_net_received numeric CHECK(mp_net_received>=0);
ALTER TABLE coupon_subsidies ADD COLUMN mp_fee_actual numeric CHECK(mp_fee_actual>=0);
ALTER TABLE coupon_subsidies ADD COLUMN reconciliation_state text NOT NULL DEFAULT 'pending' CHECK(reconciliation_state IN('pending','verified','review'));
UPDATE coupon_subsidies x SET recognized_at=COALESCE(o.fecha_recogida_real,x.updated_at),reconciliation_state=CASE WHEN o.metodo_pago='efectivo' THEN 'verified' ELSE 'pending' END FROM orders o WHERE o.id=x.order_id AND x.state='earned';
CREATE INDEX coupon_subsidies_report_at_idx ON coupon_subsidies(COALESCE(recognized_at,created_at),store_id);
CREATE TABLE coupon_settlement_batches(id uuid PRIMARY KEY,store_id bigint NOT NULL REFERENCES stores(id),reference text NOT NULL UNIQUE CHECK(length(reference) BETWEEN 6 AND 160),amount numeric NOT NULL CHECK(amount>0),recorded_by bigint NOT NULL REFERENCES users(id),created_at timestamptz NOT NULL DEFAULT now());
ALTER TABLE coupon_subsidy_settlements ADD COLUMN batch_id uuid REFERENCES coupon_settlement_batches(id);
CREATE INDEX coupon_subsidy_settlements_order_idx ON coupon_subsidy_settlements(order_id,created_at);
ALTER TABLE coupon_settlement_batches ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON coupon_settlement_batches FROM PUBLIC,anon,authenticated;
GRANT ALL ON coupon_settlement_batches TO service_role;
CREATE OR REPLACE FUNCTION dc_promotion_recognized_at() RETURNS trigger LANGUAGE plpgsql SET search_path=public AS $$ BEGIN
 IF NEW.state='earned' AND (TG_OP='INSERT' OR OLD.state IS DISTINCT FROM 'earned') THEN NEW.recognized_at=COALESCE(NEW.recognized_at,now()); END IF;
 RETURN NEW; END $$;
REVOKE ALL ON FUNCTION dc_promotion_recognized_at() FROM PUBLIC,anon,authenticated;
CREATE TRIGGER dc_promotion_recognized_at BEFORE INSERT OR UPDATE OF state ON coupon_subsidies FOR EACH ROW EXECUTE FUNCTION dc_promotion_recognized_at();
ALTER TABLE coupon_subsidies ADD COLUMN cash_commission_paid numeric NOT NULL DEFAULT 0 CHECK(cash_commission_paid>=0);
CREATE TABLE coupon_commission_receipts(id bigserial PRIMARY KEY,order_id bigint NOT NULL REFERENCES coupon_subsidies(order_id),amount numeric NOT NULL CHECK(amount>0),reference text NOT NULL UNIQUE CHECK(length(reference) BETWEEN 6 AND 200),recorded_by bigint NOT NULL REFERENCES users(id),created_at timestamptz NOT NULL DEFAULT now());
CREATE INDEX coupon_commission_receipts_order_idx ON coupon_commission_receipts(order_id,created_at);
ALTER TABLE coupon_commission_receipts ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON coupon_commission_receipts FROM PUBLIC,anon,authenticated;
GRANT ALL ON coupon_commission_receipts TO service_role;
GRANT USAGE,SELECT ON SEQUENCE coupon_commission_receipts_id_seq TO service_role;
