CREATE ROLE anon; CREATE ROLE authenticated;
CREATE TABLE users(id bigint PRIMARY KEY,rol text,nombre text,email text,updated_at timestamptz);
CREATE TABLE profiles(user_id bigint UNIQUE REFERENCES users(id),telefono text,ciudad text,direccion text,foto_perfil text,updated_at timestamptz);
CREATE TABLE stores(id bigserial PRIMARY KEY,user_id bigint REFERENCES users(id),nombre_comercio text NOT NULL,direccion text,descripcion text,horario text,latitud numeric,longitud numeric,logo_url text,cover_url text,categoria text,location_verified_at timestamptz,telefono text,activo boolean,updated_at timestamptz);
CREATE TABLE orders(id bigint PRIMARY KEY,user_id bigint REFERENCES users(id),store_id bigint REFERENCES stores(id),estado text,metodo_pago text,total numeric,updated_at timestamptz,admin_coupon_funding numeric DEFAULT 0,ready_eta timestamptz,eta_version int DEFAULT 0,eta_accepted_version int DEFAULT 0,merchant_archived_at timestamptz,terminal_at timestamptz);
CREATE TABLE notifications(id bigserial PRIMARY KEY,user_id bigint,tipo text,titulo text,mensaje text,data jsonb,event_key text,push_status text,leido boolean default false,UNIQUE(user_id,event_key));
CREATE TABLE push_devices(id bigserial PRIMARY KEY);
