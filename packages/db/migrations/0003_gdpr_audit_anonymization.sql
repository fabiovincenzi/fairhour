-- GDPR account deletion anonymizes audit actors without breaking append-only history.
-- The only permitted update is setting actor_user_id to NULL and leaving every other column
-- untouched; inserts stay unrestricted and deletes stay forbidden.
CREATE OR REPLACE FUNCTION audit_log_append_only() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
  IF TG_OP = 'UPDATE'
    AND NEW.actor_user_id IS NULL
    AND (to_jsonb(NEW) - ARRAY['actor_user_id']) = (to_jsonb(OLD) - ARRAY['actor_user_id'])
  THEN
    RETURN NEW;
  END IF;

  RAISE EXCEPTION 'audit_log is append-only';
END;
$$;
