CREATE TABLE IF NOT EXISTS public.stripe_refund_fee_review (
  order_id bigint PRIMARY KEY REFERENCES public.orders(id),
  stripe_account_id text NOT NULL,
  charge_id text NOT NULL,
  fee_id text,
  status text NOT NULL CHECK (status IN ('review','matched')),
  reason text,
  charge_refunded_cents bigint,
  fee_refunded_cents bigint,
  checked_at timestamptz NOT NULL DEFAULT now()
);

-- Refund reconciliation is server-only.
ALTER TABLE public.stripe_refund_fee_review ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public.stripe_refund_fee_review FROM PUBLIC;
DO $guard$
BEGIN
 IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname='anon') THEN REVOKE ALL ON TABLE public.stripe_refund_fee_review FROM anon; END IF;
 IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname='authenticated') THEN REVOKE ALL ON TABLE public.stripe_refund_fee_review FROM authenticated; END IF;
END
$guard$;
