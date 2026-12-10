-- Additive, idempotent Stripe Connect Direct schema.
-- This migration preserves all legacy payment rows and historic columns.
BEGIN;

CREATE TABLE IF NOT EXISTS public.stripe_connected_accounts (
  store_id bigint NOT NULL REFERENCES public.stores(id) ON DELETE CASCADE,
  stripe_account_id text NOT NULL UNIQUE,
  livemode boolean NOT NULL,
  active boolean NOT NULL DEFAULT true,
  charges_enabled boolean NOT NULL DEFAULT false,
  payouts_enabled boolean NOT NULL DEFAULT false,
  details_submitted boolean NOT NULL DEFAULT false,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (store_id, livemode)
);
CREATE INDEX IF NOT EXISTS idx_stripe_connected_accounts_account
  ON public.stripe_connected_accounts(stripe_account_id);

CREATE TABLE IF NOT EXISTS public.stripe_customer_links (
  user_id bigint NOT NULL REFERENCES public.users(id) ON DELETE CASCADE,
  stripe_account_id text NOT NULL,
  customer_id text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (user_id, stripe_account_id),
  UNIQUE (stripe_account_id, customer_id)
);
CREATE INDEX IF NOT EXISTS idx_stripe_customer_links_customer
  ON public.stripe_customer_links(customer_id);

ALTER TABLE public.coupon_subsidies
  ADD COLUMN IF NOT EXISTS processor_fee_actual numeric CHECK (processor_fee_actual >= 0),
  ADD COLUMN IF NOT EXISTS merchant_net_received numeric CHECK (merchant_net_received >= 0);
UPDATE public.coupon_subsidies AS x
  SET processor_fee_actual=COALESCE(x.processor_fee_actual,NULLIF(to_jsonb(x)->>'mp_fee_actual','')::numeric),
      merchant_net_received=COALESCE(x.merchant_net_received,NULLIF(to_jsonb(x)->>'mp_net_received','')::numeric)
  WHERE (x.processor_fee_actual IS NULL AND to_jsonb(x)->>'mp_fee_actual' IS NOT NULL)
     OR (x.merchant_net_received IS NULL AND to_jsonb(x)->>'mp_net_received' IS NOT NULL);

ALTER TABLE public.checkout_sessions
  ADD COLUMN IF NOT EXISTS stripe_account_id text,
  ADD COLUMN IF NOT EXISTS stripe_customer_id text,
  ADD COLUMN IF NOT EXISTS stripe_payment_intent_id text,
  ADD COLUMN IF NOT EXISTS platform_fee_cents integer,
  ADD COLUMN IF NOT EXISTS save_payment_method boolean NOT NULL DEFAULT false;
CREATE UNIQUE INDEX IF NOT EXISTS idx_checkout_sessions_stripe_pi
  ON public.checkout_sessions(stripe_payment_intent_id)
  WHERE stripe_payment_intent_id IS NOT NULL;

CREATE TABLE IF NOT EXISTS public.stripe_webhook_events (
  event_id text PRIMARY KEY,
  event_type text NOT NULL,
  processed_at timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE public.stripe_connected_accounts ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.stripe_customer_links ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.stripe_webhook_events ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.stripe_connected_accounts FROM PUBLIC, anon, authenticated;
REVOKE ALL ON public.stripe_customer_links FROM PUBLIC, anon, authenticated;
REVOKE ALL ON public.stripe_webhook_events FROM PUBLIC, anon, authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.stripe_connected_accounts TO service_role;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.stripe_customer_links TO service_role;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.stripe_webhook_events TO service_role;

COMMIT;
