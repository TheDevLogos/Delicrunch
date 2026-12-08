ALTER TABLE users ADD COLUMN ranking_excluded boolean NOT NULL DEFAULT false;
UPDATE users SET ranking_excluded=true WHERE lower(coalesce(email,'')) ~ '(^qa[.+_-]|@example\.(invalid|test|com)$|@test\.)';
CREATE TABLE ranking_cleanup_audit(id bigserial PRIMARY KEY,user_id bigint NOT NULL REFERENCES users(id),previous_xp bigint NOT NULL,previous_level integer,reason text NOT NULL,created_at timestamptz NOT NULL DEFAULT now());
ALTER TABLE ranking_cleanup_audit ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON ranking_cleanup_audit FROM PUBLIC,anon,authenticated;
GRANT ALL ON ranking_cleanup_audit TO service_role;
GRANT USAGE,SELECT ON SEQUENCE ranking_cleanup_audit_id_seq TO service_role;
WITH unsupported AS(SELECT p.user_id,p.total_xp,p.current_level FROM profiles p JOIN users u ON u.id=p.user_id WHERE u.rol IN('comprador','buyer','cliente') AND p.total_xp>0 AND NOT EXISTS(SELECT 1 FROM xp_transactions x WHERE x.user_id=p.user_id) AND NOT EXISTS(SELECT 1 FROM orders o WHERE o.user_id=p.user_id AND o.estado='recogido')),logged AS(INSERT INTO ranking_cleanup_audit(user_id,previous_xp,previous_level,reason) SELECT user_id,total_xp,current_level,'Unbacked ranking XP: no ledger movements or collected orders' FROM unsupported RETURNING user_id)
UPDATE profiles SET total_xp=0,current_level=1,updated_at=now() WHERE user_id IN(SELECT user_id FROM logged);
