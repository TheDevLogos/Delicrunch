BEGIN;
CREATE TABLE IF NOT EXISTS public.stripe_dispute_guard (
 order_id bigint PRIMARY KEY REFERENCES public.orders(id),
 first_event_id text NOT NULL,
 first_seen_at timestamptz NOT NULL DEFAULT now()
);
ALTER TABLE public.stripe_dispute_guard ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.stripe_dispute_guard FROM PUBLIC,anon,authenticated;
GRANT SELECT,INSERT ON public.stripe_dispute_guard TO service_role;
COMMIT;
