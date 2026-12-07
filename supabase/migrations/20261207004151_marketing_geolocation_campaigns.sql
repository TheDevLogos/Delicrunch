BEGIN;
CREATE TABLE IF NOT EXISTS marketing_settings(
 id integer PRIMARY KEY CHECK(id=1),nearby_enabled boolean NOT NULL DEFAULT false,
 daily_enabled boolean NOT NULL DEFAULT false,daily_start date,daily_time time NOT NULL DEFAULT '12:30',
 updated_at timestamptz NOT NULL DEFAULT now()
);
INSERT INTO marketing_settings(id) VALUES(1) ON CONFLICT DO NOTHING;
ALTER TABLE profiles ADD COLUMN IF NOT EXISTS nearby_packs_enabled boolean NOT NULL DEFAULT false;
ALTER TABLE profiles ADD COLUMN IF NOT EXISTS daily_campaign_enabled boolean NOT NULL DEFAULT false;
ALTER TABLE profiles ADD COLUMN IF NOT EXISTS nearby_radius_km integer NOT NULL DEFAULT 5 CHECK(nearby_radius_km BETWEEN 1 AND 5);
ALTER TABLE stores ADD COLUMN IF NOT EXISTS location_verified_at timestamptz;
CREATE TABLE IF NOT EXISTS client_notification_locations(
 user_id bigint PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
 latitude double precision NOT NULL CHECK(latitude BETWEEN -90 AND 90),longitude double precision NOT NULL CHECK(longitude BETWEEN -180 AND 180),
 accuracy_m double precision NOT NULL CHECK(accuracy_m BETWEEN 0 AND 200),
 source text NOT NULL CHECK(source IN('gps','fixed')),captured_at timestamptz NOT NULL,received_at timestamptz NOT NULL DEFAULT now(),expires_at timestamptz
);
CREATE TABLE IF NOT EXISTS pack_geo_campaigns(
 id bigserial PRIMARY KEY,product_id bigint NOT NULL REFERENCES products(id) ON DELETE CASCADE,
 published_at timestamptz NOT NULL,ring integer NOT NULL DEFAULT 1 CHECK(ring BETWEEN 1 AND 5),cycle integer NOT NULL DEFAULT 1,
 state text NOT NULL DEFAULT 'active',next_run_at timestamptz NOT NULL,expires_at timestamptz NOT NULL,
 updated_at timestamptz NOT NULL DEFAULT now(),UNIQUE(product_id,published_at)
);
CREATE INDEX IF NOT EXISTS geo_campaign_due ON pack_geo_campaigns(next_run_at) WHERE state IN('active','reserved','location');
CREATE TABLE IF NOT EXISTS marketing_daily_messages(day integer PRIMARY KEY CHECK(day BETWEEN 1 AND 30),title text NOT NULL,body text NOT NULL);
CREATE TABLE IF NOT EXISTS marketing_delivery_jobs(
 id bigserial PRIMARY KEY,user_id bigint NOT NULL REFERENCES users(id) ON DELETE CASCADE,
 notification_id bigint REFERENCES notifications(id) ON DELETE CASCADE,campaign_id bigint REFERENCES pack_geo_campaigns(id) ON DELETE CASCADE,
 kind text NOT NULL CHECK(kind IN('nearby','daily')),event_key text NOT NULL UNIQUE,ring integer,cycle integer,daily_date date,
 state text NOT NULL DEFAULT 'pending',attempts integer NOT NULL DEFAULT 0,created_at timestamptz NOT NULL DEFAULT now(),
 expires_at timestamptz NOT NULL,updated_at timestamptz NOT NULL DEFAULT now(),error text
);
CREATE INDEX IF NOT EXISTS marketing_jobs_due ON marketing_delivery_jobs(state,created_at);
CREATE INDEX IF NOT EXISTS marketing_user_frequency ON marketing_delivery_jobs(user_id,created_at);
CREATE OR REPLACE FUNCTION dc_geo_distance_m(a double precision,b double precision,c double precision,d double precision) RETURNS double precision
LANGUAGE SQL IMMUTABLE STRICT SECURITY INVOKER SET search_path=public,pg_temp AS $$
 SELECT 6371008.8*2*asin(sqrt(least(1.0,power(sin(radians(c-a)/2),2)+cos(radians(a))*cos(radians(c))*power(sin(radians(d-b)/2),2))))
$$;
REVOKE ALL ON FUNCTION dc_geo_distance_m(double precision,double precision,double precision,double precision) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION dc_geo_distance_m(double precision,double precision,double precision,double precision) TO service_role;
CREATE OR REPLACE FUNCTION dc_new_pack_campaign() RETURNS trigger LANGUAGE plpgsql SECURITY INVOKER SET search_path=public,pg_temp AS $$
DECLARE cutoff timestamptz; local_time timestamp; end_time time;
BEGIN
 IF NEW.activo IS NOT TRUE THEN RETURN NEW; END IF;
 IF TG_OP='UPDATE' THEN IF NEW.published_at IS NOT DISTINCT FROM OLD.published_at THEN RETURN NEW;END IF; END IF;
 local_time:=NEW.published_at AT TIME ZONE 'America/Chihuahua';end_time:=COALESCE(NEW.hora_recogida_fin,'18:00'::time);
 cutoff:=((local_time::date+end_time)+CASE WHEN end_time<=local_time::time THEN interval '1 day' ELSE interval '0 days' END) AT TIME ZONE 'America/Chihuahua';
 INSERT INTO pack_geo_campaigns(product_id,published_at,next_run_at,expires_at) VALUES(NEW.id,NEW.published_at,NEW.published_at+interval '5 minutes',cutoff) ON CONFLICT DO NOTHING;
 RETURN NEW;
END $$;
DROP TRIGGER IF EXISTS dc_pack_campaign ON products;
CREATE TRIGGER dc_pack_campaign AFTER INSERT OR UPDATE OF activo,published_at ON products FOR EACH ROW EXECUTE FUNCTION dc_new_pack_campaign();
CREATE OR REPLACE FUNCTION dc_invalidate_store_location() RETURNS trigger LANGUAGE plpgsql SECURITY INVOKER SET search_path=public,pg_temp AS $$
BEGIN IF NEW.latitud IS DISTINCT FROM OLD.latitud OR NEW.longitud IS DISTINCT FROM OLD.longitud THEN NEW.location_verified_at:=NULL;END IF;RETURN NEW;END $$;
DROP TRIGGER IF EXISTS dc_store_location ON stores;
CREATE TRIGGER dc_store_location BEFORE UPDATE OF latitud,longitud ON stores FOR EACH ROW EXECUTE FUNCTION dc_invalidate_store_location();
ALTER TABLE marketing_settings ENABLE ROW LEVEL SECURITY;
ALTER TABLE client_notification_locations ENABLE ROW LEVEL SECURITY;
ALTER TABLE pack_geo_campaigns ENABLE ROW LEVEL SECURITY;
ALTER TABLE marketing_daily_messages ENABLE ROW LEVEL SECURITY;
ALTER TABLE marketing_delivery_jobs ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON marketing_settings,client_notification_locations,pack_geo_campaigns,marketing_daily_messages,marketing_delivery_jobs FROM PUBLIC,anon,authenticated;
GRANT ALL ON marketing_settings,client_notification_locations,pack_geo_campaigns,marketing_daily_messages,marketing_delivery_jobs TO service_role;
GRANT USAGE,SELECT ON SEQUENCE pack_geo_campaigns_id_seq,marketing_delivery_jobs_id_seq TO service_role;
REVOKE ALL ON FUNCTION dc_new_pack_campaign(),dc_invalidate_store_location() FROM PUBLIC,anon,authenticated;
COMMIT;
BEGIN;
CREATE OR REPLACE FUNCTION dc_pause_geo_on_reservation() RETURNS trigger LANGUAGE plpgsql SECURITY INVOKER SET search_path=public,pg_temp AS $$
BEGIN
 UPDATE pack_geo_campaigns g SET state='reserved',updated_at=now() WHERE g.product_id=NEW.product_id AND EXISTS(SELECT 1 FROM orders o WHERE o.id=NEW.order_id AND o.estado<>'cancelado' AND o.created_at>=g.published_at);
 UPDATE marketing_delivery_jobs j SET state='cancelled',updated_at=now() FROM pack_geo_campaigns g WHERE j.campaign_id=g.id AND g.product_id=NEW.product_id AND g.state='reserved' AND j.state='pending';
 RETURN NEW;
END $$;
DROP TRIGGER IF EXISTS dc_reservation_pause_geo ON order_items;
CREATE TRIGGER dc_reservation_pause_geo AFTER INSERT ON order_items FOR EACH ROW EXECUTE FUNCTION dc_pause_geo_on_reservation();
CREATE OR REPLACE FUNCTION dc_resume_geo_on_cancellation() RETURNS trigger LANGUAGE plpgsql SECURITY INVOKER SET search_path=public,pg_temp AS $$
BEGIN
 IF NEW.estado='cancelado' AND OLD.estado IS DISTINCT FROM NEW.estado THEN
 UPDATE pack_geo_campaigns g SET state='active',next_run_at=now()+interval '5 minutes',updated_at=now()
 WHERE g.state='reserved' AND g.expires_at>now() AND EXISTS(SELECT 1 FROM order_items oi WHERE oi.order_id=NEW.id AND oi.product_id=g.product_id)
 AND NOT EXISTS(SELECT 1 FROM order_items oi JOIN orders o ON o.id=oi.order_id WHERE oi.product_id=g.product_id AND o.estado<>'cancelado' AND o.created_at>=g.published_at);
 END IF;RETURN NEW;
END $$;
DROP TRIGGER IF EXISTS dc_cancel_resume_geo ON orders;
CREATE TRIGGER dc_cancel_resume_geo AFTER UPDATE OF estado ON orders FOR EACH ROW EXECUTE FUNCTION dc_resume_geo_on_cancellation();
REVOKE ALL ON FUNCTION dc_pause_geo_on_reservation(),dc_resume_geo_on_cancellation() FROM PUBLIC,anon,authenticated;
COMMIT;

INSERT INTO marketing_daily_messages(day,title,body) VALUES
(1,'Tu antojo tiene superpoderes 🥪','Descubre DeliPacks del día y convierte tu próxima comida en un rescate. ¡Ayudamos y Ahorramos!'),
(2,'Plot twist: rico y con ahorro','Tu próximo antojo puede venir con descuento. Abre DeliCrunch y elige un pack que vaya contigo.'),
(3,'El planeta también tiene hambre 🌎','Hambre de menos desperdicio. Explora DeliCrunch y dale buen destino a los sabores de tu ciudad.'),
(4,'¿Team tacos o team pan?','Tu antojo tiene voto. Explora los DeliPacks y elige qué se te antoja rescatar hoy.'),
(5,'El desperdicio no estaba invitado','A tu mesa sí cabe algo rico. Date una vuelta por DeliCrunch y conoce los packs de los comercios locales.'),
(6,'Tu bolsillo pidió conocer a Deli','Comer rico y cuidar tu presupuesto hacen buen equipo. Explora DeliCrunch y compara los precios de cada pack.'),
(7,'Haz match con tu próximo antojo','Abre DeliCrunch: elige el producto, revisa qué incluye y encuentra tu próximo rescate con sabor.'),
(8,'Modo héroe: sin capa, con hambre','El primer paso de un rescate delicioso es abrir DeliCrunch. Conoce los productos del día de tu ciudad.'),
(9,'Lo local sabe a buena idea','Conecta con los comercios de Delicias y descubre sus DeliPacks. Un antojo puede acercarte a tu barrio.'),
(10,'Pequeño rescate, buen provecho','Aprovechar lo que se prepara también es cuidar recursos. Planea tu próxima comida con DeliCrunch.'),
(11,'Tu break merece algo rico','Pausa la rutina un momento. Explora DeliCrunch y busca un pack que combine con tu antojo.'),
(12,'Aquí el villano es el desperdicio','Tú puedes cambiar el final de la historia. Descubre DeliPacks y rescata los sabores del día.'),
(13,'El ahorro también se saborea','Antes de decidir qué comer, date una vuelta por DeliCrunch. Compara packs y elige con gusto.'),
(14,'Un plan que sí se antoja','Explorar, apartar y recoger. Conoce cómo disfrutar tu próximo DeliPack desde DeliCrunch.'),
(15,'Menos desperdicio, más sabor','La comida del día merece llegar a una mesa. Explora los packs y suma tu próximo rescate con DeliCrunch.'),
(16,'Deli te guardó una idea','¿Y si hoy conoces un comercio de tu ciudad? Abre DeliCrunch y explora sus productos y packs.'),
(17,'Antojo inteligente, bolsillo feliz','Elegir bien también se disfruta. Abre DeliCrunch y revisa qué incluye cada pack antes de apartar.'),
(18,'Tu ciudad tiene mucho sabor','Cambia un poco la rutina: explora comercios locales en DeliCrunch y descubre tu próximo favorito.'),
(19,'Un scroll con final delicioso','Cambia unos minutos de pantalla por una buena idea para comer. Explora DeliCrunch y encuentra inspiración.'),
(20,'Cuidar recursos también se disfruta','Detrás de cada alimento hay agua, energía y trabajo. Conoce DeliCrunch y ayuda a aprovechar lo preparado.'),
(21,'El buen gusto también compara','Revisa contenido, precio y horario en DeliCrunch. Tu próximo rescate empieza con una buena elección.'),
(22,'Deli, tu cómplice del antojo','Una visita rápida a DeliCrunch puede inspirar tu próxima comida. Explora los packs de tu ciudad.'),
(23,'Hoy puedes cambiar el final','Que el protagonista sea el buen provecho. Conoce los productos del día y elige tu próximo DeliPack.'),
(24,'Dale una vuelta a tu menú','De un platillo concreto a una variedad de pan: explora DeliCrunch y elige según tu gusto y disponibilidad.'),
(25,'Tu próxima pausa puede ayudar','Explora los DeliPacks y aprovecha los sabores locales. Comer con gusto y reducir desperdicio pueden ir juntos.'),
(26,'No necesitas capa para rescatar','Solo curiosidad y un buen antojo. Abre DeliCrunch, conoce los packs y planea cuándo recoger el tuyo.'),
(27,'El comercio local tiene historias','Conoce quién prepara tu próximo antojo. Explora DeliCrunch y acércate a los sabores de Delicias.'),
(28,'Ahorra con gusto, elige con calma','Tu presupuesto también cuenta. Compara los DeliPacks en la app y revisa el horario antes de apartar.'),
(29,'Un rescate puede ser buen hábito','Abre DeliCrunch y descubre otra forma de elegir tu comida: más provecho para ti y menos desperdicio.'),
(30,'¡Ayudamos y Ahorramos! 🧡','El mes termina; los buenos hábitos pueden seguir. Explora DeliCrunch y encuentra tu próximo rescate con sabor.')
ON CONFLICT(day) DO UPDATE SET title=EXCLUDED.title,body=EXCLUDED.body;
