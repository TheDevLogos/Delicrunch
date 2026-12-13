-- A key is scoped to a store. A partial unique index keeps older clients compatible.
ALTER TABLE public.products ADD COLUMN IF NOT EXISTS publication_request_key text;
ALTER TABLE public.products ADD COLUMN IF NOT EXISTS publication_request_digest text;
CREATE UNIQUE INDEX IF NOT EXISTS products_publication_request_key_unique
  ON public.products (store_id, publication_request_key)
  WHERE publication_request_key IS NOT NULL;
