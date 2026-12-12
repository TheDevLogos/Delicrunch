BEGIN;
CREATE TABLE IF NOT EXISTS public.stripe_dispute_reviews (
 id bigserial PRIMARY KEY,
 order_id bigint NOT NULL REFERENCES public.orders(id),
 recorded_by bigint NOT NULL REFERENCES public.users(id),
 review_key text NOT NULL UNIQUE,
 note text NOT NULL CHECK (length(note) BETWEEN 10 AND 500),
 stripe_snapshot jsonb NOT NULL,
 created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS stripe_dispute_reviews_order_idx ON public.stripe_dispute_reviews(order_id,created_at DESC);
ALTER TABLE public.stripe_dispute_reviews ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.stripe_dispute_reviews FROM PUBLIC,anon,authenticated;
GRANT SELECT,INSERT ON public.stripe_dispute_reviews TO service_role;
GRANT USAGE,SELECT ON SEQUENCE public.stripe_dispute_reviews_id_seq TO service_role;
COMMIT;
