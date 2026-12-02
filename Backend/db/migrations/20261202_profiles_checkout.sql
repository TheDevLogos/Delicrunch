BEGIN;
ALTER TABLE profiles ADD COLUMN IF NOT EXISTS onboarding_completed_at timestamptz;
ALTER TABLE profiles ADD COLUMN IF NOT EXISTS onboarding_deferred_at timestamptz;
ALTER TABLE profiles ADD COLUMN IF NOT EXISTS location_latitude double precision;
ALTER TABLE profiles ADD COLUMN IF NOT EXISTS location_longitude double precision;
ALTER TABLE profiles ADD COLUMN IF NOT EXISTS inbox_enabled boolean NOT NULL DEFAULT true;
ALTER TABLE profiles ADD COLUMN IF NOT EXISTS push_enabled boolean NOT NULL DEFAULT false;
ALTER TABLE profiles ADD COLUMN IF NOT EXISTS promotions_enabled boolean NOT NULL DEFAULT false;
ALTER TABLE push_devices ADD COLUMN IF NOT EXISTS provider text NOT NULL DEFAULT 'expo';
ALTER TABLE orders ADD COLUMN IF NOT EXISTS dc_payment_state text NOT NULL DEFAULT 'cash_due';
CREATE TABLE IF NOT EXISTS checkout_sessions (
 order_id bigint PRIMARY KEY REFERENCES orders(id), user_id bigint NOT NULL REFERENCES users(id),
 preference_id text UNIQUE, checkout_url text, payment_id text UNIQUE,
 external_reference text NOT NULL UNIQUE, expires_at timestamptz NOT NULL,
 state text NOT NULL DEFAULT 'pending', payment_channel text, updated_at timestamptz NOT NULL DEFAULT now()
);
ALTER TABLE checkout_sessions ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON checkout_sessions FROM PUBLIC,anon,authenticated;
ALTER TABLE profiles ADD COLUMN IF NOT EXISTS mercadopago_customer_id text;
CREATE TABLE IF NOT EXISTS card_form_sessions (
 token_hash text PRIMARY KEY,user_id bigint NOT NULL REFERENCES users(id),order_id bigint REFERENCES orders(id),
 expires_at timestamptz NOT NULL DEFAULT now()+interval '10 minutes',used_at timestamptz
);
ALTER TABLE card_form_sessions ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON card_form_sessions FROM PUBLIC,anon,authenticated;

CREATE TABLE IF NOT EXISTS checkout_payment_events (
 payment_id text PRIMARY KEY, order_id bigint NOT NULL REFERENCES orders(id), amount numeric(12,2) NOT NULL,
 state text NOT NULL, received_at timestamptz NOT NULL DEFAULT now()
);
ALTER TABLE checkout_payment_events ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON checkout_payment_events FROM PUBLIC,anon,authenticated;
CREATE OR REPLACE FUNCTION public.notify_order_operation() RETURNS trigger
LANGUAGE plpgsql SECURITY INVOKER SET search_path=public,pg_temp AS $$
DECLARE recipient RECORD; title TEXT; body TEXT; ref TEXT; destination TEXT;
BEGIN
 IF TG_OP='UPDATE' AND NEW.estado IS NOT DISTINCT FROM OLD.estado THEN RETURN NEW; END IF;
 ref:='DC-'||LPAD(NEW.id::text,GREATEST(6,LENGTH(NEW.id::text)),'0');
 FOR recipient IN
   SELECT id,rol FROM public.users WHERE id=NEW.user_id
   OR id=(SELECT user_id FROM public.stores WHERE id=NEW.store_id) OR rol='admin'
 LOOP
   destination:=CASE recipient.rol WHEN 'admin' THEN 'admin_order' WHEN 'comercio' THEN 'merchant_order' ELSE 'buyer_order' END;
   title:=CASE NEW.estado WHEN 'confirmado' THEN 'Reserva confirmada' WHEN 'en_preparacion' THEN 'Pedido en preparación'
     WHEN 'listo' THEN 'Pedido listo para recoger' WHEN 'recogido' THEN 'Entrega confirmada'
     WHEN 'cancelado' THEN 'Pedido cancelado' ELSE 'Pedido actualizado' END;
   body:=ref||CASE NEW.estado WHEN 'confirmado' THEN CASE WHEN NEW.metodo_pago='efectivo' THEN ': reserva registrada. Pago pendiente en el comercio.' ELSE ': reserva registrada. Pago en línea aprobado.' END
     WHEN 'en_preparacion' THEN ': el comercio comenzó la preparación.'
     WHEN 'listo' THEN ': puedes pasar al comercio a recogerlo.'
     WHEN 'recogido' THEN ': el comercio confirmó la entrega.'
     WHEN 'cancelado' THEN ': se canceló la reserva y se liberó el stock.' ELSE ': consulta el detalle.' END;
   INSERT INTO public.notifications(user_id,tipo,titulo,mensaje,data,event_key)
     VALUES(recipient.id,'pedido',title,body,jsonb_build_object('type',destination,'orderId',NEW.id,'status',NEW.estado),
       'order:'||NEW.id||':'||NEW.estado) ON CONFLICT(user_id,event_key) DO NOTHING;
   IF NEW.estado='recogido' AND NEW.metodo_pago='efectivo' THEN
     INSERT INTO public.notifications(user_id,tipo,titulo,mensaje,data,event_key)
       VALUES(recipient.id,'pago','Cobro en efectivo confirmado',ref||': $'||NEW.total||' MXN registrados por el comercio al entregar. No es un cargo en línea.',
         jsonb_build_object('type',destination,'orderId',NEW.id,'status',NEW.estado),
         'cash:'||NEW.id) ON CONFLICT(user_id,event_key) DO NOTHING;
   END IF;
 END LOOP;
 RETURN NEW;
END $$;

COMMIT;
