CREATE TABLE IF NOT EXISTS public.mp_seller_connections (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),store_id bigint NOT NULL REFERENCES public.stores(id),sandbox boolean NOT NULL,
 collector_id text NOT NULL,access_cipher text NOT NULL,refresh_cipher text NOT NULL,public_key text,expires_at timestamptz NOT NULL,
 active boolean NOT NULL DEFAULT true,created_at timestamptz NOT NULL DEFAULT now(),updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX IF NOT EXISTS mp_seller_active_store ON public.mp_seller_connections(store_id,sandbox) WHERE active;
CREATE TABLE IF NOT EXISTS public.mp_oauth_states (
 state_hash text PRIMARY KEY,user_id bigint NOT NULL REFERENCES public.users(id),store_id bigint NOT NULL REFERENCES public.stores(id),
 verifier_cipher text NOT NULL,sandbox boolean NOT NULL,expires_at timestamptz NOT NULL DEFAULT now()+interval '10 minutes',used_at timestamptz
);
CREATE TABLE IF NOT EXISTS public.mp_customer_links (
 user_id bigint NOT NULL REFERENCES public.users(id),connection_id uuid NOT NULL REFERENCES public.mp_seller_connections(id),customer_id text NOT NULL,
 PRIMARY KEY(user_id,connection_id)
);
ALTER TABLE public.checkout_sessions ADD COLUMN IF NOT EXISTS seller_connection_id uuid REFERENCES public.mp_seller_connections(id);
ALTER TABLE public.checkout_sessions ADD COLUMN IF NOT EXISTS collector_id text;
ALTER TABLE public.checkout_sessions ADD COLUMN IF NOT EXISTS platform_fee numeric(12,2);
ALTER TABLE public.checkout_sessions ADD COLUMN IF NOT EXISTS processing_fee_quote numeric(12,2);
ALTER TABLE public.checkout_sessions ADD COLUMN IF NOT EXISTS seller_net_target numeric(12,2);
ALTER TABLE public.checkout_sessions ADD COLUMN IF NOT EXISTS settlement_difference numeric(12,2);
ALTER TABLE public.card_form_sessions ADD COLUMN IF NOT EXISTS seller_connection_id uuid REFERENCES public.mp_seller_connections(id);
ALTER TABLE public.mp_seller_connections ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.mp_oauth_states ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.mp_customer_links ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.mp_seller_connections,public.mp_oauth_states,public.mp_customer_links FROM anon,authenticated;
GRANT ALL ON public.mp_seller_connections,public.mp_oauth_states,public.mp_customer_links TO service_role;
