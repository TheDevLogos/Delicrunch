BEGIN;
CREATE TABLE IF NOT EXISTS public.stripe_dispute_audit (
 event_id text PRIMARY KEY,
 order_id bigint NOT NULL REFERENCES public.orders(id),
 stripe_account_id text NOT NULL,
 dispute_id text NOT NULL,
 event_type text NOT NULL,
 dispute_status text,
 stripe_created_at bigint,
 received_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS stripe_dispute_audit_order_idx ON public.stripe_dispute_audit(order_id,received_at DESC);
ALTER TABLE public.stripe_dispute_audit ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.stripe_dispute_audit FROM PUBLIC,anon,authenticated;
GRANT SELECT,INSERT ON public.stripe_dispute_audit TO service_role;
COMMIT;
