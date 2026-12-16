BEGIN;
CREATE TABLE IF NOT EXISTS public.stripe_reconciliation_evidence (
 id bigserial PRIMARY KEY,
 order_id bigint NOT NULL REFERENCES public.coupon_subsidies(order_id),
 recorded_by bigint NOT NULL REFERENCES public.users(id),
 stripe_account_id text NOT NULL,
 stripe_payment_intent_id text NOT NULL,
 result jsonb NOT NULL,
 recorded_at timestamptz NOT NULL DEFAULT now(),
 invalidated_at timestamptz,
 invalidation_reason text
);
CREATE INDEX IF NOT EXISTS stripe_reconciliation_evidence_order_idx ON public.stripe_reconciliation_evidence(order_id,recorded_at DESC);
ALTER TABLE public.stripe_reconciliation_evidence ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.stripe_reconciliation_evidence FROM PUBLIC,anon,authenticated;
GRANT SELECT,INSERT,UPDATE ON public.stripe_reconciliation_evidence TO service_role;
GRANT USAGE,SELECT ON SEQUENCE public.stripe_reconciliation_evidence_id_seq TO service_role;
COMMIT;
