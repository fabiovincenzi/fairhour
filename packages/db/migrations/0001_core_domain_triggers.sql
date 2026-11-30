CREATE OR REPLACE FUNCTION set_updated_at() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
  NEW.updated_at := now();
  RETURN NEW;
END;
$$;
--> statement-breakpoint
DO $$
DECLARE
  target_table text;
BEGIN
  FOREACH target_table IN ARRAY ARRAY[
    'users',
    'sessions',
    'accounts',
    'verifications',
    'workspaces',
    'memberships',
    'workspace_invitations',
    'clients',
    'projects',
    'tasks',
    'tags',
    'time_entries',
    'rates',
    'budgets',
    'expenses',
    'tax_profiles',
    'invoices',
    'invoice_lines',
    'invoice_number_counters',
    'share_links',
    'api_tokens',
    'webhooks'
  ] LOOP
    EXECUTE format(
      'CREATE TRIGGER %I BEFORE UPDATE ON %I FOR EACH ROW EXECUTE FUNCTION set_updated_at()',
      target_table || '_set_updated_at',
      target_table
    );
  END LOOP;
END;
$$;
--> statement-breakpoint
CREATE OR REPLACE FUNCTION invoices_issued_immutable() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
  IF OLD.status = 'draft' THEN
    RETURN CASE WHEN TG_OP = 'DELETE' THEN OLD ELSE NEW END;
  END IF;

  IF TG_OP = 'UPDATE'
    AND OLD.status = 'issued'
    AND NEW.status = 'void'
    AND NEW.voided_at IS NOT NULL
    AND NEW.void_reason IS NOT NULL
    AND (to_jsonb(NEW) - ARRAY['status', 'voided_at', 'void_reason', 'voided_by', 'updated_at', 'updated_by'])
      = (to_jsonb(OLD) - ARRAY['status', 'voided_at', 'void_reason', 'voided_by', 'updated_at', 'updated_by'])
  THEN
    RETURN NEW;
  END IF;

  RAISE EXCEPTION 'invoice % is immutable once issued', OLD.id;
END;
$$;
--> statement-breakpoint
CREATE OR REPLACE FUNCTION invoice_lines_issued_immutable() RETURNS trigger
LANGUAGE plpgsql AS $$
DECLARE
  parent_status text;
BEGIN
  SELECT status INTO parent_status
  FROM invoices
  WHERE workspace_id = OLD.workspace_id AND id = OLD.invoice_id;

  IF parent_status IS NULL OR parent_status = 'draft' THEN
    RETURN CASE WHEN TG_OP = 'DELETE' THEN OLD ELSE NEW END;
  END IF;

  RAISE EXCEPTION 'invoice line % belongs to an invoice that is not a draft', OLD.id;
END;
$$;
--> statement-breakpoint
CREATE OR REPLACE FUNCTION invoice_line_entries_issued_immutable() RETURNS trigger
LANGUAGE plpgsql AS $$
DECLARE
  parent_status text;
BEGIN
  SELECT invoice.status INTO parent_status
  FROM invoice_lines line
  JOIN invoices invoice
    ON invoice.workspace_id = line.workspace_id
   AND invoice.id = line.invoice_id
  WHERE line.workspace_id = OLD.workspace_id AND line.id = OLD.invoice_line_id;

  IF parent_status IS NULL OR parent_status = 'draft' THEN
    RETURN CASE WHEN TG_OP = 'DELETE' THEN OLD ELSE NEW END;
  END IF;

  RAISE EXCEPTION 'invoice line entry provenance is immutable once the invoice is issued';
END;
$$;
--> statement-breakpoint
CREATE OR REPLACE FUNCTION audit_log_append_only() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
  RAISE EXCEPTION 'audit_log is append-only';
END;
$$;
--> statement-breakpoint
CREATE TRIGGER invoices_issued_immutable
  BEFORE UPDATE OR DELETE ON invoices
  FOR EACH ROW EXECUTE FUNCTION invoices_issued_immutable();
--> statement-breakpoint
CREATE TRIGGER invoice_lines_issued_immutable
  BEFORE UPDATE OR DELETE ON invoice_lines
  FOR EACH ROW EXECUTE FUNCTION invoice_lines_issued_immutable();
--> statement-breakpoint
CREATE TRIGGER invoice_line_entries_issued_immutable
  BEFORE UPDATE OR DELETE ON invoice_line_entries
  FOR EACH ROW EXECUTE FUNCTION invoice_line_entries_issued_immutable();
--> statement-breakpoint
CREATE TRIGGER audit_log_append_only
  BEFORE UPDATE OR DELETE ON audit_log
  FOR EACH ROW EXECUTE FUNCTION audit_log_append_only();
