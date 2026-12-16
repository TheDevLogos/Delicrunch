BEGIN;
CREATE TABLE IF NOT EXISTS public.stripe_external_transfer_reports (
 id bigserial PRIMARY KEY,
 order_id bigint NOT NULL REFERENCES public.coupon_subsidies(order_id),
 amount numeric(12,2) NOT NULL CHECK (amount > 0),
 reference text NOT NULL UNIQUE CHECK (length(reference) BETWEEN 6 AND 200),
 recorded_by bigint NOT NULL REFERENCES public.users(id),
 payment_state_snapshot text NOT NULL,
 subsidy_state_snapshot text NOT NULL,
 created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS stripe_external_transfer_reports_order_idx ON public.stripe_external_transfer_reports(order_id,created_at);
ALTER TABLE public.stripe_external_transfer_reports ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.stripe_external_transfer_reports FROM PUBLIC,anon,authenticated;
GRANT SELECT,INSERT ON public.stripe_external_transfer_reports TO service_role;
GRANT USAGE,SELECT ON SEQUENCE public.stripe_external_transfer_reports_id_seq TO service_role;
COMMIT;
