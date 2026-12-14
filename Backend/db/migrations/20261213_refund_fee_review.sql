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
