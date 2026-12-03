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
   title:=CASE NEW.estado WHEN 'pendiente' THEN 'Nuevo pedido pendiente de pago' WHEN 'confirmado' THEN 'Reserva confirmada' WHEN 'en_preparacion' THEN 'Pedido en preparación'
     WHEN 'listo' THEN 'Pedido listo para recoger' WHEN 'recogido' THEN 'Entrega confirmada'
     WHEN 'cancelado' THEN 'Pedido cancelado' ELSE 'Pedido actualizado' END;
   body:=ref||CASE NEW.estado WHEN 'pendiente' THEN ': el cliente inició una reserva. Aún no hay pago confirmado.' WHEN 'confirmado' THEN CASE WHEN NEW.metodo_pago='efectivo' THEN ': reserva registrada. Pago pendiente en el comercio.' ELSE ': reserva registrada. Pago en línea aprobado.' END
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

CREATE OR REPLACE FUNCTION public.schedule_pickup_inbox() RETURNS trigger LANGUAGE plpgsql SECURITY INVOKER SET search_path=public,pg_temp AS $$
DECLARE minutes integer; recipient bigint;
BEGIN
 DELETE FROM notifications n WHERE n.data->>'orderId'=NEW.id::text AND (n.visible_at>NOW() OR n.push_status IN('pending','sending'))
 AND (n.data->>'type'='pickup_reminder' OR (n.data->>'arrivalReminder'='true' AND (NEW.estado NOT IN('confirmado','en_preparacion','listo') OR NEW.fecha_recogida_programada IS DISTINCT FROM (n.data->>'pickupAt')::timestamptz)));
 IF NEW.estado NOT IN('confirmado','en_preparacion','listo') OR NEW.fecha_recogida_programada IS NULL OR COALESCE(NEW.dc_payment_state,'') IN('refunded','charged_back') THEN RETURN NEW; END IF;
 FOR recipient IN SELECT NEW.user_id UNION SELECT user_id FROM stores WHERE id=NEW.store_id LOOP
 FOREACH minutes IN ARRAY ARRAY[20,10,5] LOOP
 IF NEW.fecha_recogida_programada-make_interval(mins=>minutes)>NOW() THEN
 INSERT INTO notifications(user_id,tipo,titulo,mensaje,data,event_key,visible_at,push_status)
 VALUES(recipient,'pedido',CASE WHEN recipient=NEW.user_id THEN 'Tu recogida se acerca' ELSE 'Llegada estimada de cliente' END,
 'Pedido DC-'||NEW.id||': aviso de '||minutes||' min antes de la recogida programada. Confirma la hora estimada en el pedido.',
 jsonb_build_object('type',CASE WHEN recipient=NEW.user_id THEN 'buyer_order' ELSE 'merchant_order' END,'orderId',NEW.id,'arrivalReminder',true,'pickupAt',NEW.fecha_recogida_programada),
 'arrival:'||NEW.id||':'||extract(epoch FROM NEW.fecha_recogida_programada)::text||':'||minutes,
 NEW.fecha_recogida_programada-make_interval(mins=>minutes),'pending') ON CONFLICT(user_id,event_key) DO NOTHING;
 END IF;END LOOP;END LOOP;RETURN NEW;
END $$;
DROP TRIGGER IF EXISTS pickup_inbox_schedule ON public.orders;
CREATE TRIGGER pickup_inbox_schedule AFTER INSERT OR UPDATE OF estado,fecha_recogida_programada ON public.orders FOR EACH ROW EXECUTE FUNCTION public.schedule_pickup_inbox();
REVOKE ALL ON FUNCTION public.schedule_pickup_inbox() FROM PUBLIC,anon,authenticated;
DELETE FROM public.notifications WHERE data->>'type'='pickup_reminder' AND visible_at>NOW();
