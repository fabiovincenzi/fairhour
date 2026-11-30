CREATE TABLE "api_tokens" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"workspace_id" uuid NOT NULL,
	"user_id" text NOT NULL,
	"name" text NOT NULL,
	"token_prefix" text NOT NULL,
	"token_hash" char(64) NOT NULL,
	"scopes" text[] DEFAULT '{}'::text[] NOT NULL,
	"expires_at" timestamp with time zone,
	"last_used_at" timestamp with time zone,
	"revoked_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "api_tokens_workspace_id_id_unique" UNIQUE("workspace_id","id"),
	CONSTRAINT "api_tokens_scopes_valid" CHECK ("api_tokens"."scopes" <@ ARRAY['read', 'write']::text[])
);
--> statement-breakpoint
CREATE TABLE "audit_log" (
	"id" bigint PRIMARY KEY GENERATED ALWAYS AS IDENTITY (sequence name "audit_log_id_seq" INCREMENT BY 1 MINVALUE 1 MAXVALUE 9223372036854775807 START WITH 1 CACHE 1),
	"workspace_id" uuid NOT NULL,
	"actor_user_id" text,
	"actor_kind" text DEFAULT 'user' NOT NULL,
	"action" text NOT NULL,
	"entity_type" text NOT NULL,
	"entity_id" uuid NOT NULL,
	"diff" jsonb NOT NULL,
	"request_id" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "audit_log_actor_kind_valid" CHECK ("audit_log"."actor_kind" IN ('user', 'system', 'api_token')),
	CONSTRAINT "audit_log_diff_object" CHECK (jsonb_typeof("audit_log"."diff") = 'object')
);
--> statement-breakpoint
CREATE TABLE "accounts" (
	"id" text PRIMARY KEY NOT NULL,
	"user_id" text NOT NULL,
	"account_id" text NOT NULL,
	"provider_id" text NOT NULL,
	"access_token" text,
	"refresh_token" text,
	"id_token" text,
	"access_token_expires_at" timestamp with time zone,
	"refresh_token_expires_at" timestamp with time zone,
	"scope" text,
	"password" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "sessions" (
	"id" text PRIMARY KEY NOT NULL,
	"token" text NOT NULL,
	"user_id" text NOT NULL,
	"expires_at" timestamp with time zone NOT NULL,
	"ip_address" text,
	"user_agent" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "users" (
	"id" text PRIMARY KEY NOT NULL,
	"name" text NOT NULL,
	"email" text NOT NULL,
	"email_verified" boolean DEFAULT false NOT NULL,
	"image" text,
	"locale" text DEFAULT 'en' NOT NULL,
	"time_zone" text DEFAULT 'UTC' NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "verifications" (
	"id" text PRIMARY KEY NOT NULL,
	"identifier" text NOT NULL,
	"value" text NOT NULL,
	"expires_at" timestamp with time zone NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "budgets" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"workspace_id" uuid NOT NULL,
	"project_id" uuid NOT NULL,
	"kind" text NOT NULL,
	"seconds" bigint,
	"amount_minor" bigint,
	"amount_currency" char(3),
	"thresholds" numeric(6, 4)[] DEFAULT '{0.8000,1.0000}'::numeric(6,4)[] NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"created_by" text,
	"updated_by" text,
	"archived_at" timestamp with time zone,
	"archived_by" text,
	CONSTRAINT "budgets_workspace_id_id_unique" UNIQUE("workspace_id","id"),
	CONSTRAINT "budgets_kind_valid" CHECK ("budgets"."kind" IN ('hours', 'amount')),
	CONSTRAINT "budgets_thresholds_present" CHECK (cardinality("budgets"."thresholds") > 0),
	CONSTRAINT "budgets_kind_fields_valid" CHECK ((
        ("budgets"."kind" = 'hours' AND "budgets"."seconds" IS NOT NULL AND "budgets"."seconds" > 0 AND "budgets"."amount_minor" IS NULL AND "budgets"."amount_currency" IS NULL) OR
        ("budgets"."kind" = 'amount' AND "budgets"."amount_minor" IS NOT NULL AND "budgets"."amount_minor" > 0 AND "budgets"."amount_currency" IS NOT NULL AND "budgets"."seconds" IS NULL)
      )),
	CONSTRAINT "budgets_amount_currency_format" CHECK ("budgets"."amount_currency" IS NULL OR "budgets"."amount_currency" ~ '^[A-Z]{3}$')
);
--> statement-breakpoint
CREATE TABLE "clients" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"workspace_id" uuid NOT NULL,
	"name" text NOT NULL,
	"legal_name" text,
	"kind" text DEFAULT 'business' NOT NULL,
	"country" char(2) NOT NULL,
	"vat_id" text,
	"tax_code" text,
	"email" text,
	"phone" text,
	"address_line1" text,
	"address_line2" text,
	"postal_code" text,
	"city" text,
	"province" text,
	"pec" text,
	"sdi_code" text,
	"is_withholding_agent" boolean DEFAULT false NOT NULL,
	"currency" char(3) NOT NULL,
	"billing_mode" text DEFAULT 'hourly' NOT NULL,
	"fixed_amount_minor" bigint,
	"fixed_amount_currency" char(3),
	"hours_per_day" numeric(8, 4),
	"half_day_max_hours" numeric(8, 4),
	"rounding_kind" text DEFAULT 'none' NOT NULL,
	"rounding_minutes" smallint,
	"rounding_direction" text,
	"rounding_scope" text DEFAULT 'entry' NOT NULL,
	"payment_terms_days" integer DEFAULT 30 NOT NULL,
	"notes" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"created_by" text,
	"updated_by" text,
	"archived_at" timestamp with time zone,
	"archived_by" text,
	CONSTRAINT "clients_workspace_id_id_unique" UNIQUE("workspace_id","id"),
	CONSTRAINT "clients_kind_valid" CHECK ("clients"."kind" IN ('business', 'individual', 'public-administration')),
	CONSTRAINT "clients_billing_mode_valid" CHECK ("clients"."billing_mode" IN ('hourly', 'fixed', 'day-rate')),
	CONSTRAINT "clients_rounding_kind_valid" CHECK ("clients"."rounding_kind" IN ('none', 'step')),
	CONSTRAINT "clients_rounding_scope_valid" CHECK ("clients"."rounding_scope" IN ('entry', 'line')),
	CONSTRAINT "clients_rounding_minutes_valid" CHECK ("clients"."rounding_minutes" IS NULL OR "clients"."rounding_minutes" IN (6, 15, 30)),
	CONSTRAINT "clients_rounding_direction_valid" CHECK ("clients"."rounding_direction" IS NULL OR "clients"."rounding_direction" IN ('up', 'nearest', 'down')),
	CONSTRAINT "clients_currency_format" CHECK ("clients"."currency" ~ '^[A-Z]{3}$'),
	CONSTRAINT "clients_fixed_amount_currency_format" CHECK ("clients"."fixed_amount_currency" IS NULL OR "clients"."fixed_amount_currency" ~ '^[A-Z]{3}$'),
	CONSTRAINT "clients_country_format" CHECK ("clients"."country" ~ '^[A-Z]{2}$'),
	CONSTRAINT "clients_payment_terms_days_valid" CHECK ("clients"."payment_terms_days" >= 0),
	CONSTRAINT "clients_fixed_amount_pair" CHECK (("clients"."fixed_amount_minor" IS NULL) = ("clients"."fixed_amount_currency" IS NULL)),
	CONSTRAINT "clients_fixed_amount_required" CHECK ("clients"."billing_mode" <> 'fixed' OR "clients"."fixed_amount_minor" IS NOT NULL),
	CONSTRAINT "clients_day_rate_hours_required" CHECK ("clients"."billing_mode" <> 'day-rate' OR ("clients"."hours_per_day" > 0 AND "clients"."half_day_max_hours" > 0)),
	CONSTRAINT "clients_rounding_step_complete" CHECK ("clients"."rounding_kind" <> 'step' OR ("clients"."rounding_minutes" IS NOT NULL AND "clients"."rounding_direction" IS NOT NULL))
);
--> statement-breakpoint
CREATE TABLE "expenses" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"workspace_id" uuid NOT NULL,
	"client_id" uuid,
	"project_id" uuid,
	"task_id" uuid,
	"kind" text NOT NULL,
	"spent_on" date NOT NULL,
	"description" text NOT NULL,
	"quantity" numeric(20, 8) DEFAULT '1' NOT NULL,
	"unit" text NOT NULL,
	"unit_price_amount" numeric(20, 8) NOT NULL,
	"unit_price_currency" char(3) NOT NULL,
	"amount_minor" bigint NOT NULL,
	"amount_currency" char(3) NOT NULL,
	"billable" boolean DEFAULT true NOT NULL,
	"notes" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"created_by" text,
	"updated_by" text,
	"archived_at" timestamp with time zone,
	"archived_by" text,
	CONSTRAINT "expenses_workspace_id_id_unique" UNIQUE("workspace_id","id"),
	CONSTRAINT "expenses_kind_valid" CHECK ("expenses"."kind" IN ('expense', 'reimbursement', 'goods', 'mileage')),
	CONSTRAINT "expenses_unit_valid" CHECK ("expenses"."unit" IN ('item', 'km')),
	CONSTRAINT "expenses_kind_unit_consistent" CHECK (("expenses"."kind" = 'mileage' AND "expenses"."unit" = 'km') OR ("expenses"."kind" <> 'mileage' AND "expenses"."unit" = 'item')),
	CONSTRAINT "expenses_amounts_valid" CHECK ("expenses"."quantity" >= 0 AND "expenses"."unit_price_amount" >= 0 AND "expenses"."amount_minor" >= 0),
	CONSTRAINT "expenses_task_requires_project" CHECK ("expenses"."task_id" IS NULL OR "expenses"."project_id" IS NOT NULL),
	CONSTRAINT "expenses_currencies_match" CHECK ("expenses"."amount_currency" = "expenses"."unit_price_currency"),
	CONSTRAINT "expenses_currencies_format" CHECK ("expenses"."amount_currency" ~ '^[A-Z]{3}$' AND "expenses"."unit_price_currency" ~ '^[A-Z]{3}$')
);
--> statement-breakpoint
CREATE TABLE "invoice_line_entries" (
	"workspace_id" uuid NOT NULL,
	"invoice_line_id" uuid NOT NULL,
	"time_entry_id" uuid NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "invoice_line_entries_workspace_id_invoice_line_id_time_entry_id_pk" PRIMARY KEY("workspace_id","invoice_line_id","time_entry_id")
);
--> statement-breakpoint
CREATE TABLE "invoice_lines" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"workspace_id" uuid NOT NULL,
	"invoice_id" uuid NOT NULL,
	"position" integer NOT NULL,
	"kind" text NOT NULL,
	"project_id" uuid,
	"task_id" uuid,
	"expense_id" uuid,
	"description" text NOT NULL,
	"quantity" numeric(20, 8) NOT NULL,
	"unit" text NOT NULL,
	"unit_price_amount" numeric(20, 8) NOT NULL,
	"unit_price_currency" char(3) NOT NULL,
	"treatment_kind" text DEFAULT 'standard' NOT NULL,
	"treatment_rate" numeric(9, 6),
	"treatment_reference" text,
	"amount_minor" bigint NOT NULL,
	"amount_currency" char(3) NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"created_by" text,
	"updated_by" text,
	CONSTRAINT "invoice_lines_workspace_id_id_unique" UNIQUE("workspace_id","id"),
	CONSTRAINT "invoice_lines_invoice_position_unique" UNIQUE("invoice_id","position"),
	CONSTRAINT "invoice_lines_position_valid" CHECK ("invoice_lines"."position" >= 0),
	CONSTRAINT "invoice_lines_kind_valid" CHECK ("invoice_lines"."kind" IN ('service', 'expense', 'reimbursement', 'mileage', 'goods')),
	CONSTRAINT "invoice_lines_unit_valid" CHECK ("invoice_lines"."unit" IN ('hour', 'day', 'km', 'item', 'lump-sum')),
	CONSTRAINT "invoice_lines_treatment_kind_valid" CHECK ("invoice_lines"."treatment_kind" IN ('standard', 'rate', 'exempt', 'out-of-scope', 'excluded')),
	CONSTRAINT "invoice_lines_treatment_rate_pair" CHECK (("invoice_lines"."treatment_kind" = 'rate') = ("invoice_lines"."treatment_rate" IS NOT NULL)),
	CONSTRAINT "invoice_lines_amounts_valid" CHECK ("invoice_lines"."quantity" >= 0 AND "invoice_lines"."unit_price_amount" >= 0 AND "invoice_lines"."amount_minor" >= 0),
	CONSTRAINT "invoice_lines_task_requires_project" CHECK ("invoice_lines"."task_id" IS NULL OR "invoice_lines"."project_id" IS NOT NULL),
	CONSTRAINT "invoice_lines_currencies_match" CHECK ("invoice_lines"."amount_currency" = "invoice_lines"."unit_price_currency"),
	CONSTRAINT "invoice_lines_currencies_format" CHECK ("invoice_lines"."amount_currency" ~ '^[A-Z]{3}$' AND "invoice_lines"."unit_price_currency" ~ '^[A-Z]{3}$')
);
--> statement-breakpoint
CREATE TABLE "invoice_number_counters" (
	"workspace_id" uuid NOT NULL,
	"document_kind" text NOT NULL,
	"year" integer NOT NULL,
	"last_sequence" integer DEFAULT 0 NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "invoice_number_counters_workspace_id_document_kind_year_pk" PRIMARY KEY("workspace_id","document_kind","year"),
	CONSTRAINT "invoice_number_counters_document_kind_valid" CHECK ("invoice_number_counters"."document_kind" IN ('invoice', 'credit-note')),
	CONSTRAINT "invoice_number_counters_year_valid" CHECK ("invoice_number_counters"."year" BETWEEN 1900 AND 9999),
	CONSTRAINT "invoice_number_counters_last_sequence_valid" CHECK ("invoice_number_counters"."last_sequence" >= 0)
);
--> statement-breakpoint
CREATE TABLE "invoices" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"workspace_id" uuid NOT NULL,
	"client_id" uuid NOT NULL,
	"tax_profile_id" uuid,
	"status" text DEFAULT 'draft' NOT NULL,
	"document_kind" text DEFAULT 'invoice' NOT NULL,
	"issue_date" date NOT NULL,
	"period_from" date,
	"period_to" date,
	"currency" char(3) NOT NULL,
	"number" text,
	"number_year" integer,
	"number_sequence" integer,
	"issued_at" timestamp with time zone,
	"voided_at" timestamp with time zone,
	"void_reason" text,
	"client_snapshot" jsonb DEFAULT '{}'::jsonb NOT NULL,
	"notes" text,
	"payment_terms_days" integer,
	"due_date" date,
	"subtotal_minor" bigint,
	"tax_total_minor" bigint,
	"withholding_total_minor" bigint,
	"total_minor" bigint,
	"net_payable_minor" bigint,
	"computation_json" jsonb,
	"computation_formatted_json" jsonb,
	"computation_hash" char(64),
	"pack_id" text,
	"pack_version" text,
	"parameters_id" text,
	"parameters_effective_from" date,
	"computed_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"created_by" text,
	"updated_by" text,
	"issued_by" text,
	"voided_by" text,
	CONSTRAINT "invoices_workspace_id_id_unique" UNIQUE("workspace_id","id"),
	CONSTRAINT "invoices_status_valid" CHECK ("invoices"."status" IN ('draft', 'issued', 'void')),
	CONSTRAINT "invoices_document_kind_valid" CHECK ("invoices"."document_kind" IN ('invoice', 'credit-note')),
	CONSTRAINT "invoices_period_pair" CHECK (("invoices"."period_from" IS NULL) = ("invoices"."period_to" IS NULL)),
	CONSTRAINT "invoices_period_order" CHECK ("invoices"."period_from" IS NULL OR "invoices"."period_to" >= "invoices"."period_from"),
	CONSTRAINT "invoices_payment_terms_valid" CHECK ("invoices"."payment_terms_days" IS NULL OR "invoices"."payment_terms_days" >= 0),
	CONSTRAINT "invoices_number_pair" CHECK (("invoices"."number" IS NULL) = ("invoices"."number_year" IS NULL) AND ("invoices"."number" IS NULL) = ("invoices"."number_sequence" IS NULL)),
	CONSTRAINT "invoices_number_year_valid" CHECK ("invoices"."number_year" IS NULL OR "invoices"."number_year" BETWEEN 1900 AND 9999),
	CONSTRAINT "invoices_number_sequence_valid" CHECK ("invoices"."number_sequence" IS NULL OR "invoices"."number_sequence" > 0),
	CONSTRAINT "invoices_currency_format" CHECK ("invoices"."currency" ~ '^[A-Z]{3}$'),
	CONSTRAINT "invoices_issue_complete" CHECK ("invoices"."status" = 'draft' OR (
        "invoices"."number" IS NOT NULL AND "invoices"."issued_at" IS NOT NULL AND
        "invoices"."computation_json" IS NOT NULL AND "invoices"."computation_formatted_json" IS NOT NULL AND
        "invoices"."computation_hash" IS NOT NULL AND "invoices"."pack_id" IS NOT NULL AND
        "invoices"."pack_version" IS NOT NULL AND "invoices"."subtotal_minor" IS NOT NULL AND
        "invoices"."tax_total_minor" IS NOT NULL AND "invoices"."withholding_total_minor" IS NOT NULL AND
        "invoices"."total_minor" IS NOT NULL AND "invoices"."net_payable_minor" IS NOT NULL
      )),
	CONSTRAINT "invoices_void_complete" CHECK ("invoices"."status" <> 'void' OR ("invoices"."voided_at" IS NOT NULL AND "invoices"."void_reason" IS NOT NULL)),
	CONSTRAINT "invoices_totals_valid" CHECK (("invoices"."subtotal_minor" IS NULL OR "invoices"."subtotal_minor" >= 0) AND
          ("invoices"."tax_total_minor" IS NULL OR "invoices"."tax_total_minor" >= 0) AND
          ("invoices"."withholding_total_minor" IS NULL OR "invoices"."withholding_total_minor" >= 0) AND
          ("invoices"."total_minor" IS NULL OR "invoices"."total_minor" >= 0) AND
          ("invoices"."net_payable_minor" IS NULL OR "invoices"."net_payable_minor" >= 0))
);
--> statement-breakpoint
CREATE TABLE "projects" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"workspace_id" uuid NOT NULL,
	"client_id" uuid NOT NULL,
	"name" text NOT NULL,
	"code" text,
	"description" text,
	"currency" char(3) NOT NULL,
	"billing_mode" text DEFAULT 'hourly' NOT NULL,
	"fixed_amount_minor" bigint,
	"fixed_amount_currency" char(3),
	"hours_per_day" numeric(8, 4),
	"half_day_max_hours" numeric(8, 4),
	"rounding_kind" text DEFAULT 'none' NOT NULL,
	"rounding_minutes" smallint,
	"rounding_direction" text,
	"rounding_scope" text DEFAULT 'entry' NOT NULL,
	"is_billable" boolean DEFAULT true NOT NULL,
	"color" text,
	"starts_on" date,
	"ends_on" date,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"created_by" text,
	"updated_by" text,
	"archived_at" timestamp with time zone,
	"archived_by" text,
	CONSTRAINT "projects_workspace_id_id_unique" UNIQUE("workspace_id","id"),
	CONSTRAINT "projects_billing_mode_valid" CHECK ("projects"."billing_mode" IN ('hourly', 'fixed', 'day-rate')),
	CONSTRAINT "projects_rounding_kind_valid" CHECK ("projects"."rounding_kind" IN ('none', 'step')),
	CONSTRAINT "projects_rounding_scope_valid" CHECK ("projects"."rounding_scope" IN ('entry', 'line')),
	CONSTRAINT "projects_rounding_minutes_valid" CHECK ("projects"."rounding_minutes" IS NULL OR "projects"."rounding_minutes" IN (6, 15, 30)),
	CONSTRAINT "projects_rounding_direction_valid" CHECK ("projects"."rounding_direction" IS NULL OR "projects"."rounding_direction" IN ('up', 'nearest', 'down')),
	CONSTRAINT "projects_currency_format" CHECK ("projects"."currency" ~ '^[A-Z]{3}$'),
	CONSTRAINT "projects_fixed_amount_currency_format" CHECK ("projects"."fixed_amount_currency" IS NULL OR "projects"."fixed_amount_currency" ~ '^[A-Z]{3}$'),
	CONSTRAINT "projects_fixed_amount_pair" CHECK (("projects"."fixed_amount_minor" IS NULL) = ("projects"."fixed_amount_currency" IS NULL)),
	CONSTRAINT "projects_fixed_amount_required" CHECK ("projects"."billing_mode" <> 'fixed' OR "projects"."fixed_amount_minor" IS NOT NULL),
	CONSTRAINT "projects_day_rate_hours_required" CHECK ("projects"."billing_mode" <> 'day-rate' OR ("projects"."hours_per_day" > 0 AND "projects"."half_day_max_hours" > 0)),
	CONSTRAINT "projects_rounding_step_complete" CHECK ("projects"."rounding_kind" <> 'step' OR ("projects"."rounding_minutes" IS NOT NULL AND "projects"."rounding_direction" IS NOT NULL)),
	CONSTRAINT "projects_dates_valid" CHECK ("projects"."starts_on" IS NULL OR "projects"."ends_on" IS NULL OR "projects"."ends_on" >= "projects"."starts_on")
);
--> statement-breakpoint
CREATE TABLE "rates" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"workspace_id" uuid NOT NULL,
	"scope" text NOT NULL,
	"client_id" uuid,
	"project_id" uuid,
	"task_id" uuid,
	"unit" text NOT NULL,
	"amount" numeric(20, 8) NOT NULL,
	"currency" char(3) NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"created_by" text,
	"updated_by" text,
	"archived_at" timestamp with time zone,
	"archived_by" text,
	CONSTRAINT "rates_workspace_id_id_unique" UNIQUE("workspace_id","id"),
	CONSTRAINT "rates_scope_valid" CHECK ("rates"."scope" IN ('workspace', 'client', 'project', 'task')),
	CONSTRAINT "rates_unit_valid" CHECK ("rates"."unit" IN ('hour', 'day')),
	CONSTRAINT "rates_amount_valid" CHECK ("rates"."amount" >= 0),
	CONSTRAINT "rates_currency_format" CHECK ("rates"."currency" ~ '^[A-Z]{3}$'),
	CONSTRAINT "rates_exactly_one_target" CHECK ((
        ("rates"."scope" = 'workspace' AND "rates"."client_id" IS NULL AND "rates"."project_id" IS NULL AND "rates"."task_id" IS NULL) OR
        ("rates"."scope" = 'client' AND "rates"."client_id" IS NOT NULL AND "rates"."project_id" IS NULL AND "rates"."task_id" IS NULL) OR
        ("rates"."scope" = 'project' AND "rates"."client_id" IS NULL AND "rates"."project_id" IS NOT NULL AND "rates"."task_id" IS NULL) OR
        ("rates"."scope" = 'task' AND "rates"."client_id" IS NULL AND "rates"."project_id" IS NULL AND "rates"."task_id" IS NOT NULL)
      ))
);
--> statement-breakpoint
CREATE TABLE "share_links" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"workspace_id" uuid NOT NULL,
	"created_by" text NOT NULL,
	"kind" text NOT NULL,
	"params" jsonb NOT NULL,
	"token_hash" char(64) NOT NULL,
	"expires_at" timestamp with time zone NOT NULL,
	"revoked_at" timestamp with time zone,
	"last_accessed_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "share_links_workspace_id_id_unique" UNIQUE("workspace_id","id"),
	CONSTRAINT "share_links_kind_valid" CHECK ("share_links"."kind" IN ('report')),
	CONSTRAINT "share_links_params_object" CHECK (jsonb_typeof("share_links"."params") = 'object')
);
--> statement-breakpoint
CREATE TABLE "tags" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"workspace_id" uuid NOT NULL,
	"name" text NOT NULL,
	"color" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"created_by" text,
	"updated_by" text,
	"archived_at" timestamp with time zone,
	"archived_by" text,
	CONSTRAINT "tags_workspace_id_id_unique" UNIQUE("workspace_id","id")
);
--> statement-breakpoint
CREATE TABLE "tasks" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"workspace_id" uuid NOT NULL,
	"project_id" uuid NOT NULL,
	"name" text NOT NULL,
	"description" text,
	"estimate_seconds" bigint,
	"is_billable" boolean DEFAULT true NOT NULL,
	"position" integer DEFAULT 0 NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"created_by" text,
	"updated_by" text,
	"archived_at" timestamp with time zone,
	"archived_by" text,
	CONSTRAINT "tasks_workspace_id_id_unique" UNIQUE("workspace_id","id"),
	CONSTRAINT "tasks_workspace_project_id_unique" UNIQUE("workspace_id","project_id","id"),
	CONSTRAINT "tasks_estimate_seconds_valid" CHECK ("tasks"."estimate_seconds" IS NULL OR "tasks"."estimate_seconds" >= 0)
);
--> statement-breakpoint
CREATE TABLE "tax_profiles" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"workspace_id" uuid NOT NULL,
	"name" text DEFAULT 'Default' NOT NULL,
	"pack_id" text NOT NULL,
	"country" char(2) NOT NULL,
	"config" jsonb DEFAULT '{}'::jsonb NOT NULL,
	"is_default" boolean DEFAULT false NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"created_by" text,
	"updated_by" text,
	"archived_at" timestamp with time zone,
	"archived_by" text,
	CONSTRAINT "tax_profiles_workspace_id_id_unique" UNIQUE("workspace_id","id"),
	CONSTRAINT "tax_profiles_pack_id_format" CHECK ("tax_profiles"."pack_id" ~ '^[a-z][a-z0-9-]{0,31}$'),
	CONSTRAINT "tax_profiles_config_object" CHECK (jsonb_typeof("tax_profiles"."config") = 'object'),
	CONSTRAINT "tax_profiles_country_format" CHECK ("tax_profiles"."country" ~ '^[A-Z]{2}$')
);
--> statement-breakpoint
CREATE TABLE "time_entries" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"workspace_id" uuid NOT NULL,
	"user_id" text NOT NULL,
	"project_id" uuid,
	"task_id" uuid,
	"description" text DEFAULT '' NOT NULL,
	"started_at" timestamp with time zone NOT NULL,
	"ended_at" timestamp with time zone,
	"duration_seconds" bigint DEFAULT 0 NOT NULL,
	"billable" boolean DEFAULT true NOT NULL,
	"source" text DEFAULT 'web' NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"created_by" text,
	"updated_by" text,
	"deleted_at" timestamp with time zone,
	"deleted_by" text,
	CONSTRAINT "time_entries_workspace_id_id_unique" UNIQUE("workspace_id","id"),
	CONSTRAINT "time_entries_ended_after_started" CHECK ("time_entries"."ended_at" IS NULL OR "time_entries"."ended_at" > "time_entries"."started_at"),
	CONSTRAINT "time_entries_task_requires_project" CHECK ("time_entries"."task_id" IS NULL OR "time_entries"."project_id" IS NOT NULL),
	CONSTRAINT "time_entries_duration_valid" CHECK ("time_entries"."duration_seconds" >= 0),
	CONSTRAINT "time_entries_source_valid" CHECK ("time_entries"."source" IN ('web', 'desktop', 'api', 'import'))
);
--> statement-breakpoint
CREATE TABLE "time_entry_tags" (
	"workspace_id" uuid NOT NULL,
	"time_entry_id" uuid NOT NULL,
	"tag_id" uuid NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "time_entry_tags_workspace_id_time_entry_id_tag_id_pk" PRIMARY KEY("workspace_id","time_entry_id","tag_id")
);
--> statement-breakpoint
CREATE TABLE "webhook_deliveries" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"workspace_id" uuid NOT NULL,
	"webhook_id" uuid NOT NULL,
	"event" text NOT NULL,
	"payload" jsonb NOT NULL,
	"status" text DEFAULT 'pending' NOT NULL,
	"attempts" integer DEFAULT 0 NOT NULL,
	"next_attempt_at" timestamp with time zone,
	"last_attempt_at" timestamp with time zone,
	"response_status" integer,
	"response_excerpt" text,
	"last_error" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"delivered_at" timestamp with time zone,
	CONSTRAINT "webhook_deliveries_workspace_id_id_unique" UNIQUE("workspace_id","id"),
	CONSTRAINT "webhook_deliveries_status_valid" CHECK ("webhook_deliveries"."status" IN ('pending', 'delivering', 'succeeded', 'failed')),
	CONSTRAINT "webhook_deliveries_attempts_valid" CHECK ("webhook_deliveries"."attempts" >= 0)
);
--> statement-breakpoint
CREATE TABLE "webhooks" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"workspace_id" uuid NOT NULL,
	"name" text,
	"url" text NOT NULL,
	"secret_ciphertext" text NOT NULL,
	"events" text[] NOT NULL,
	"active" boolean DEFAULT true NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"created_by" text,
	"updated_by" text,
	"archived_at" timestamp with time zone,
	"archived_by" text,
	CONSTRAINT "webhooks_workspace_id_id_unique" UNIQUE("workspace_id","id"),
	CONSTRAINT "webhooks_events_present" CHECK (cardinality("webhooks"."events") > 0)
);
--> statement-breakpoint
CREATE TABLE "memberships" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"workspace_id" uuid NOT NULL,
	"user_id" text NOT NULL,
	"role" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"created_by" text,
	"updated_by" text,
	CONSTRAINT "memberships_workspace_id_id_unique" UNIQUE("workspace_id","id"),
	CONSTRAINT "memberships_role_valid" CHECK ("memberships"."role" IN ('owner', 'admin', 'member', 'viewer'))
);
--> statement-breakpoint
CREATE TABLE "workspace_invitations" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"workspace_id" uuid NOT NULL,
	"email" text NOT NULL,
	"role" text NOT NULL,
	"token_hash" char(64) NOT NULL,
	"invited_by" text,
	"expires_at" timestamp with time zone NOT NULL,
	"accepted_at" timestamp with time zone,
	"revoked_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"created_by" text,
	"updated_by" text,
	CONSTRAINT "workspace_invitations_workspace_id_id_unique" UNIQUE("workspace_id","id"),
	CONSTRAINT "workspace_invitations_role_valid" CHECK ("workspace_invitations"."role" IN ('owner', 'admin', 'member', 'viewer'))
);
--> statement-breakpoint
CREATE TABLE "workspaces" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"name" text NOT NULL,
	"slug" text NOT NULL,
	"default_currency" char(3) DEFAULT 'EUR' NOT NULL,
	"default_time_zone" text DEFAULT 'UTC' NOT NULL,
	"default_locale" text DEFAULT 'en' NOT NULL,
	"settings" jsonb DEFAULT '{}'::jsonb NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"created_by" text,
	"updated_by" text,
	"archived_at" timestamp with time zone,
	"archived_by" text,
	CONSTRAINT "workspaces_slug_format" CHECK ("workspaces"."slug" ~ '^[a-z0-9]+(-[a-z0-9]+)*$'),
	CONSTRAINT "workspaces_settings_object" CHECK (jsonb_typeof("workspaces"."settings") = 'object'),
	CONSTRAINT "workspaces_currency_format" CHECK ("workspaces"."default_currency" ~ '^[A-Z]{3}$'),
	CONSTRAINT "workspaces_locale_supported" CHECK ("workspaces"."default_locale" IN ('en', 'it'))
);
--> statement-breakpoint
ALTER TABLE "api_tokens" ADD CONSTRAINT "api_tokens_workspace_id_workspaces_id_fk" FOREIGN KEY ("workspace_id") REFERENCES "public"."workspaces"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "api_tokens" ADD CONSTRAINT "api_tokens_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "audit_log" ADD CONSTRAINT "audit_log_workspace_id_workspaces_id_fk" FOREIGN KEY ("workspace_id") REFERENCES "public"."workspaces"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "audit_log" ADD CONSTRAINT "audit_log_actor_user_id_users_id_fk" FOREIGN KEY ("actor_user_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "accounts" ADD CONSTRAINT "accounts_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "sessions" ADD CONSTRAINT "sessions_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "budgets" ADD CONSTRAINT "budgets_workspace_id_workspaces_id_fk" FOREIGN KEY ("workspace_id") REFERENCES "public"."workspaces"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "budgets" ADD CONSTRAINT "budgets_created_by_users_id_fk" FOREIGN KEY ("created_by") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "budgets" ADD CONSTRAINT "budgets_updated_by_users_id_fk" FOREIGN KEY ("updated_by") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "budgets" ADD CONSTRAINT "budgets_archived_by_users_id_fk" FOREIGN KEY ("archived_by") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "budgets" ADD CONSTRAINT "budgets_workspace_project_fk" FOREIGN KEY ("workspace_id","project_id") REFERENCES "public"."projects"("workspace_id","id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "clients" ADD CONSTRAINT "clients_workspace_id_workspaces_id_fk" FOREIGN KEY ("workspace_id") REFERENCES "public"."workspaces"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "clients" ADD CONSTRAINT "clients_created_by_users_id_fk" FOREIGN KEY ("created_by") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "clients" ADD CONSTRAINT "clients_updated_by_users_id_fk" FOREIGN KEY ("updated_by") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "clients" ADD CONSTRAINT "clients_archived_by_users_id_fk" FOREIGN KEY ("archived_by") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "expenses" ADD CONSTRAINT "expenses_workspace_id_workspaces_id_fk" FOREIGN KEY ("workspace_id") REFERENCES "public"."workspaces"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "expenses" ADD CONSTRAINT "expenses_created_by_users_id_fk" FOREIGN KEY ("created_by") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "expenses" ADD CONSTRAINT "expenses_updated_by_users_id_fk" FOREIGN KEY ("updated_by") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "expenses" ADD CONSTRAINT "expenses_archived_by_users_id_fk" FOREIGN KEY ("archived_by") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "expenses" ADD CONSTRAINT "expenses_workspace_client_fk" FOREIGN KEY ("workspace_id","client_id") REFERENCES "public"."clients"("workspace_id","id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "expenses" ADD CONSTRAINT "expenses_workspace_project_fk" FOREIGN KEY ("workspace_id","project_id") REFERENCES "public"."projects"("workspace_id","id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "expenses" ADD CONSTRAINT "expenses_workspace_project_task_fk" FOREIGN KEY ("workspace_id","project_id","task_id") REFERENCES "public"."tasks"("workspace_id","project_id","id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "invoice_line_entries" ADD CONSTRAINT "invoice_line_entries_workspace_id_workspaces_id_fk" FOREIGN KEY ("workspace_id") REFERENCES "public"."workspaces"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "invoice_line_entries" ADD CONSTRAINT "invoice_line_entries_workspace_line_fk" FOREIGN KEY ("workspace_id","invoice_line_id") REFERENCES "public"."invoice_lines"("workspace_id","id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "invoice_line_entries" ADD CONSTRAINT "invoice_line_entries_workspace_time_entry_fk" FOREIGN KEY ("workspace_id","time_entry_id") REFERENCES "public"."time_entries"("workspace_id","id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "invoice_lines" ADD CONSTRAINT "invoice_lines_workspace_id_workspaces_id_fk" FOREIGN KEY ("workspace_id") REFERENCES "public"."workspaces"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "invoice_lines" ADD CONSTRAINT "invoice_lines_created_by_users_id_fk" FOREIGN KEY ("created_by") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "invoice_lines" ADD CONSTRAINT "invoice_lines_updated_by_users_id_fk" FOREIGN KEY ("updated_by") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "invoice_lines" ADD CONSTRAINT "invoice_lines_workspace_invoice_fk" FOREIGN KEY ("workspace_id","invoice_id") REFERENCES "public"."invoices"("workspace_id","id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "invoice_lines" ADD CONSTRAINT "invoice_lines_workspace_project_fk" FOREIGN KEY ("workspace_id","project_id") REFERENCES "public"."projects"("workspace_id","id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "invoice_lines" ADD CONSTRAINT "invoice_lines_workspace_project_task_fk" FOREIGN KEY ("workspace_id","project_id","task_id") REFERENCES "public"."tasks"("workspace_id","project_id","id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "invoice_lines" ADD CONSTRAINT "invoice_lines_workspace_expense_fk" FOREIGN KEY ("workspace_id","expense_id") REFERENCES "public"."expenses"("workspace_id","id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "invoice_number_counters" ADD CONSTRAINT "invoice_number_counters_workspace_id_workspaces_id_fk" FOREIGN KEY ("workspace_id") REFERENCES "public"."workspaces"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "invoices" ADD CONSTRAINT "invoices_workspace_id_workspaces_id_fk" FOREIGN KEY ("workspace_id") REFERENCES "public"."workspaces"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "invoices" ADD CONSTRAINT "invoices_created_by_users_id_fk" FOREIGN KEY ("created_by") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "invoices" ADD CONSTRAINT "invoices_updated_by_users_id_fk" FOREIGN KEY ("updated_by") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "invoices" ADD CONSTRAINT "invoices_issued_by_users_id_fk" FOREIGN KEY ("issued_by") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "invoices" ADD CONSTRAINT "invoices_voided_by_users_id_fk" FOREIGN KEY ("voided_by") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "invoices" ADD CONSTRAINT "invoices_workspace_client_fk" FOREIGN KEY ("workspace_id","client_id") REFERENCES "public"."clients"("workspace_id","id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "invoices" ADD CONSTRAINT "invoices_workspace_tax_profile_fk" FOREIGN KEY ("workspace_id","tax_profile_id") REFERENCES "public"."tax_profiles"("workspace_id","id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "projects" ADD CONSTRAINT "projects_workspace_id_workspaces_id_fk" FOREIGN KEY ("workspace_id") REFERENCES "public"."workspaces"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "projects" ADD CONSTRAINT "projects_created_by_users_id_fk" FOREIGN KEY ("created_by") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "projects" ADD CONSTRAINT "projects_updated_by_users_id_fk" FOREIGN KEY ("updated_by") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "projects" ADD CONSTRAINT "projects_archived_by_users_id_fk" FOREIGN KEY ("archived_by") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "projects" ADD CONSTRAINT "projects_workspace_client_fk" FOREIGN KEY ("workspace_id","client_id") REFERENCES "public"."clients"("workspace_id","id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "rates" ADD CONSTRAINT "rates_workspace_id_workspaces_id_fk" FOREIGN KEY ("workspace_id") REFERENCES "public"."workspaces"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "rates" ADD CONSTRAINT "rates_created_by_users_id_fk" FOREIGN KEY ("created_by") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "rates" ADD CONSTRAINT "rates_updated_by_users_id_fk" FOREIGN KEY ("updated_by") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "rates" ADD CONSTRAINT "rates_archived_by_users_id_fk" FOREIGN KEY ("archived_by") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "rates" ADD CONSTRAINT "rates_workspace_client_fk" FOREIGN KEY ("workspace_id","client_id") REFERENCES "public"."clients"("workspace_id","id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "rates" ADD CONSTRAINT "rates_workspace_project_fk" FOREIGN KEY ("workspace_id","project_id") REFERENCES "public"."projects"("workspace_id","id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "rates" ADD CONSTRAINT "rates_workspace_task_fk" FOREIGN KEY ("workspace_id","task_id") REFERENCES "public"."tasks"("workspace_id","id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "share_links" ADD CONSTRAINT "share_links_workspace_id_workspaces_id_fk" FOREIGN KEY ("workspace_id") REFERENCES "public"."workspaces"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "share_links" ADD CONSTRAINT "share_links_created_by_users_id_fk" FOREIGN KEY ("created_by") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "tags" ADD CONSTRAINT "tags_workspace_id_workspaces_id_fk" FOREIGN KEY ("workspace_id") REFERENCES "public"."workspaces"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "tags" ADD CONSTRAINT "tags_created_by_users_id_fk" FOREIGN KEY ("created_by") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "tags" ADD CONSTRAINT "tags_updated_by_users_id_fk" FOREIGN KEY ("updated_by") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "tags" ADD CONSTRAINT "tags_archived_by_users_id_fk" FOREIGN KEY ("archived_by") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "tasks" ADD CONSTRAINT "tasks_workspace_id_workspaces_id_fk" FOREIGN KEY ("workspace_id") REFERENCES "public"."workspaces"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "tasks" ADD CONSTRAINT "tasks_created_by_users_id_fk" FOREIGN KEY ("created_by") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "tasks" ADD CONSTRAINT "tasks_updated_by_users_id_fk" FOREIGN KEY ("updated_by") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "tasks" ADD CONSTRAINT "tasks_archived_by_users_id_fk" FOREIGN KEY ("archived_by") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "tasks" ADD CONSTRAINT "tasks_workspace_project_fk" FOREIGN KEY ("workspace_id","project_id") REFERENCES "public"."projects"("workspace_id","id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "tax_profiles" ADD CONSTRAINT "tax_profiles_workspace_id_workspaces_id_fk" FOREIGN KEY ("workspace_id") REFERENCES "public"."workspaces"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "tax_profiles" ADD CONSTRAINT "tax_profiles_created_by_users_id_fk" FOREIGN KEY ("created_by") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "tax_profiles" ADD CONSTRAINT "tax_profiles_updated_by_users_id_fk" FOREIGN KEY ("updated_by") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "tax_profiles" ADD CONSTRAINT "tax_profiles_archived_by_users_id_fk" FOREIGN KEY ("archived_by") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "time_entries" ADD CONSTRAINT "time_entries_workspace_id_workspaces_id_fk" FOREIGN KEY ("workspace_id") REFERENCES "public"."workspaces"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "time_entries" ADD CONSTRAINT "time_entries_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "time_entries" ADD CONSTRAINT "time_entries_created_by_users_id_fk" FOREIGN KEY ("created_by") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "time_entries" ADD CONSTRAINT "time_entries_updated_by_users_id_fk" FOREIGN KEY ("updated_by") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "time_entries" ADD CONSTRAINT "time_entries_deleted_by_users_id_fk" FOREIGN KEY ("deleted_by") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "time_entries" ADD CONSTRAINT "time_entries_workspace_project_fk" FOREIGN KEY ("workspace_id","project_id") REFERENCES "public"."projects"("workspace_id","id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "time_entries" ADD CONSTRAINT "time_entries_workspace_project_task_fk" FOREIGN KEY ("workspace_id","project_id","task_id") REFERENCES "public"."tasks"("workspace_id","project_id","id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "time_entry_tags" ADD CONSTRAINT "time_entry_tags_workspace_id_workspaces_id_fk" FOREIGN KEY ("workspace_id") REFERENCES "public"."workspaces"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "time_entry_tags" ADD CONSTRAINT "time_entry_tags_workspace_time_entry_fk" FOREIGN KEY ("workspace_id","time_entry_id") REFERENCES "public"."time_entries"("workspace_id","id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "time_entry_tags" ADD CONSTRAINT "time_entry_tags_workspace_tag_fk" FOREIGN KEY ("workspace_id","tag_id") REFERENCES "public"."tags"("workspace_id","id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "webhook_deliveries" ADD CONSTRAINT "webhook_deliveries_workspace_id_workspaces_id_fk" FOREIGN KEY ("workspace_id") REFERENCES "public"."workspaces"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "webhook_deliveries" ADD CONSTRAINT "webhook_deliveries_workspace_webhook_fk" FOREIGN KEY ("workspace_id","webhook_id") REFERENCES "public"."webhooks"("workspace_id","id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "webhooks" ADD CONSTRAINT "webhooks_workspace_id_workspaces_id_fk" FOREIGN KEY ("workspace_id") REFERENCES "public"."workspaces"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "webhooks" ADD CONSTRAINT "webhooks_created_by_users_id_fk" FOREIGN KEY ("created_by") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "webhooks" ADD CONSTRAINT "webhooks_updated_by_users_id_fk" FOREIGN KEY ("updated_by") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "webhooks" ADD CONSTRAINT "webhooks_archived_by_users_id_fk" FOREIGN KEY ("archived_by") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "memberships" ADD CONSTRAINT "memberships_workspace_id_workspaces_id_fk" FOREIGN KEY ("workspace_id") REFERENCES "public"."workspaces"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "memberships" ADD CONSTRAINT "memberships_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "memberships" ADD CONSTRAINT "memberships_created_by_users_id_fk" FOREIGN KEY ("created_by") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "memberships" ADD CONSTRAINT "memberships_updated_by_users_id_fk" FOREIGN KEY ("updated_by") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "workspace_invitations" ADD CONSTRAINT "workspace_invitations_workspace_id_workspaces_id_fk" FOREIGN KEY ("workspace_id") REFERENCES "public"."workspaces"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "workspace_invitations" ADD CONSTRAINT "workspace_invitations_invited_by_users_id_fk" FOREIGN KEY ("invited_by") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "workspace_invitations" ADD CONSTRAINT "workspace_invitations_created_by_users_id_fk" FOREIGN KEY ("created_by") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "workspace_invitations" ADD CONSTRAINT "workspace_invitations_updated_by_users_id_fk" FOREIGN KEY ("updated_by") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "workspaces" ADD CONSTRAINT "workspaces_created_by_users_id_fk" FOREIGN KEY ("created_by") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "workspaces" ADD CONSTRAINT "workspaces_updated_by_users_id_fk" FOREIGN KEY ("updated_by") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "workspaces" ADD CONSTRAINT "workspaces_archived_by_users_id_fk" FOREIGN KEY ("archived_by") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "api_tokens_token_hash_unique" ON "api_tokens" USING btree ("token_hash");--> statement-breakpoint
CREATE INDEX "api_tokens_workspace_user_idx" ON "api_tokens" USING btree ("workspace_id","user_id");--> statement-breakpoint
CREATE INDEX "api_tokens_token_hash_idx" ON "api_tokens" USING btree ("token_hash");--> statement-breakpoint
CREATE INDEX "audit_log_workspace_entity_idx" ON "audit_log" USING btree ("workspace_id","entity_type","entity_id","created_at" DESC NULLS LAST);--> statement-breakpoint
CREATE INDEX "audit_log_workspace_created_idx" ON "audit_log" USING btree ("workspace_id","created_at" DESC NULLS LAST);--> statement-breakpoint
CREATE INDEX "audit_log_actor_created_idx" ON "audit_log" USING btree ("actor_user_id","created_at" DESC NULLS LAST);--> statement-breakpoint
CREATE UNIQUE INDEX "accounts_provider_account_unique" ON "accounts" USING btree ("provider_id","account_id");--> statement-breakpoint
CREATE INDEX "accounts_user_id_idx" ON "accounts" USING btree ("user_id");--> statement-breakpoint
CREATE UNIQUE INDEX "sessions_token_unique" ON "sessions" USING btree ("token");--> statement-breakpoint
CREATE INDEX "sessions_user_id_idx" ON "sessions" USING btree ("user_id");--> statement-breakpoint
CREATE INDEX "sessions_expires_at_idx" ON "sessions" USING btree ("expires_at");--> statement-breakpoint
CREATE UNIQUE INDEX "users_email_unique" ON "users" USING btree ("email");--> statement-breakpoint
CREATE INDEX "users_created_at_idx" ON "users" USING btree ("created_at");--> statement-breakpoint
CREATE INDEX "verifications_identifier_idx" ON "verifications" USING btree ("identifier");--> statement-breakpoint
CREATE INDEX "verifications_expires_at_idx" ON "verifications" USING btree ("expires_at");--> statement-breakpoint
CREATE UNIQUE INDEX "budgets_workspace_project_unique" ON "budgets" USING btree ("workspace_id","project_id") WHERE "budgets"."archived_at" IS NULL;--> statement-breakpoint
CREATE INDEX "budgets_workspace_archived_idx" ON "budgets" USING btree ("workspace_id","archived_at");--> statement-breakpoint
CREATE UNIQUE INDEX "clients_workspace_name_unique" ON "clients" USING btree ("workspace_id",lower("name")) WHERE "clients"."archived_at" IS NULL;--> statement-breakpoint
CREATE INDEX "clients_workspace_archived_name_idx" ON "clients" USING btree ("workspace_id","archived_at","name");--> statement-breakpoint
CREATE INDEX "clients_workspace_email_idx" ON "clients" USING btree ("workspace_id","email");--> statement-breakpoint
CREATE INDEX "expenses_workspace_spent_on_idx" ON "expenses" USING btree ("workspace_id","spent_on");--> statement-breakpoint
CREATE INDEX "expenses_workspace_project_spent_on_idx" ON "expenses" USING btree ("workspace_id","project_id","spent_on");--> statement-breakpoint
CREATE INDEX "expenses_workspace_client_spent_on_idx" ON "expenses" USING btree ("workspace_id","client_id","spent_on");--> statement-breakpoint
CREATE INDEX "expenses_workspace_archived_idx" ON "expenses" USING btree ("workspace_id","archived_at");--> statement-breakpoint
CREATE INDEX "invoice_line_entries_workspace_time_entry_idx" ON "invoice_line_entries" USING btree ("workspace_id","time_entry_id");--> statement-breakpoint
CREATE INDEX "invoice_lines_workspace_invoice_position_idx" ON "invoice_lines" USING btree ("workspace_id","invoice_id","position");--> statement-breakpoint
CREATE INDEX "invoice_lines_workspace_project_idx" ON "invoice_lines" USING btree ("workspace_id","project_id");--> statement-breakpoint
CREATE UNIQUE INDEX "invoices_workspace_number_unique" ON "invoices" USING btree ("workspace_id","number") WHERE "invoices"."number" IS NOT NULL;--> statement-breakpoint
CREATE UNIQUE INDEX "invoices_workspace_year_sequence_unique" ON "invoices" USING btree ("workspace_id","number_year","number_sequence") WHERE "invoices"."number" IS NOT NULL;--> statement-breakpoint
CREATE INDEX "invoices_workspace_status_issue_date_idx" ON "invoices" USING btree ("workspace_id","status","issue_date" DESC NULLS LAST);--> statement-breakpoint
CREATE INDEX "invoices_workspace_client_issue_date_idx" ON "invoices" USING btree ("workspace_id","client_id","issue_date" DESC NULLS LAST);--> statement-breakpoint
CREATE UNIQUE INDEX "projects_workspace_client_name_unique" ON "projects" USING btree ("workspace_id","client_id",lower("name")) WHERE "projects"."archived_at" IS NULL;--> statement-breakpoint
CREATE INDEX "projects_workspace_client_archived_idx" ON "projects" USING btree ("workspace_id","client_id","archived_at");--> statement-breakpoint
CREATE INDEX "projects_workspace_archived_name_idx" ON "projects" USING btree ("workspace_id","archived_at","name");--> statement-breakpoint
CREATE UNIQUE INDEX "rates_workspace_unit_unique" ON "rates" USING btree ("workspace_id","unit") WHERE "rates"."scope" = 'workspace' AND "rates"."archived_at" IS NULL;--> statement-breakpoint
CREATE UNIQUE INDEX "rates_workspace_client_unit_unique" ON "rates" USING btree ("workspace_id","client_id","unit") WHERE "rates"."scope" = 'client' AND "rates"."archived_at" IS NULL;--> statement-breakpoint
CREATE UNIQUE INDEX "rates_workspace_project_unit_unique" ON "rates" USING btree ("workspace_id","project_id","unit") WHERE "rates"."scope" = 'project' AND "rates"."archived_at" IS NULL;--> statement-breakpoint
CREATE UNIQUE INDEX "rates_workspace_task_unit_unique" ON "rates" USING btree ("workspace_id","task_id","unit") WHERE "rates"."scope" = 'task' AND "rates"."archived_at" IS NULL;--> statement-breakpoint
CREATE INDEX "rates_workspace_scope_archived_idx" ON "rates" USING btree ("workspace_id","scope","archived_at");--> statement-breakpoint
CREATE UNIQUE INDEX "share_links_token_hash_unique" ON "share_links" USING btree ("token_hash");--> statement-breakpoint
CREATE INDEX "share_links_workspace_created_idx" ON "share_links" USING btree ("workspace_id","created_at" DESC NULLS LAST);--> statement-breakpoint
CREATE INDEX "share_links_expires_idx" ON "share_links" USING btree ("expires_at") WHERE "share_links"."revoked_at" IS NULL;--> statement-breakpoint
CREATE UNIQUE INDEX "tags_workspace_name_unique" ON "tags" USING btree ("workspace_id",lower("name")) WHERE "tags"."archived_at" IS NULL;--> statement-breakpoint
CREATE INDEX "tags_workspace_archived_name_idx" ON "tags" USING btree ("workspace_id","archived_at","name");--> statement-breakpoint
CREATE UNIQUE INDEX "tasks_workspace_project_name_unique" ON "tasks" USING btree ("workspace_id","project_id",lower("name")) WHERE "tasks"."archived_at" IS NULL;--> statement-breakpoint
CREATE INDEX "tasks_workspace_project_archived_position_idx" ON "tasks" USING btree ("workspace_id","project_id","archived_at","position");--> statement-breakpoint
CREATE UNIQUE INDEX "tax_profiles_workspace_default_unique" ON "tax_profiles" USING btree ("workspace_id") WHERE "tax_profiles"."is_default" AND "tax_profiles"."archived_at" IS NULL;--> statement-breakpoint
CREATE UNIQUE INDEX "tax_profiles_workspace_name_unique" ON "tax_profiles" USING btree ("workspace_id",lower("name")) WHERE "tax_profiles"."archived_at" IS NULL;--> statement-breakpoint
CREATE INDEX "tax_profiles_workspace_archived_idx" ON "tax_profiles" USING btree ("workspace_id","archived_at");--> statement-breakpoint
CREATE UNIQUE INDEX "time_entries_one_running_per_user" ON "time_entries" USING btree ("user_id") WHERE "time_entries"."ended_at" IS NULL AND "time_entries"."deleted_at" IS NULL;--> statement-breakpoint
CREATE INDEX "time_entries_workspace_user_started_idx" ON "time_entries" USING btree ("workspace_id","user_id","started_at" DESC NULLS LAST) WHERE "time_entries"."deleted_at" IS NULL;--> statement-breakpoint
CREATE INDEX "time_entries_workspace_project_started_idx" ON "time_entries" USING btree ("workspace_id","project_id","started_at" DESC NULLS LAST) WHERE "time_entries"."deleted_at" IS NULL;--> statement-breakpoint
CREATE INDEX "time_entries_workspace_task_started_idx" ON "time_entries" USING btree ("workspace_id","task_id","started_at" DESC NULLS LAST) WHERE "time_entries"."deleted_at" IS NULL;--> statement-breakpoint
CREATE INDEX "time_entries_workspace_started_idx" ON "time_entries" USING btree ("workspace_id","started_at" DESC NULLS LAST) WHERE "time_entries"."deleted_at" IS NULL;--> statement-breakpoint
CREATE INDEX "time_entry_tags_workspace_tag_idx" ON "time_entry_tags" USING btree ("workspace_id","tag_id");--> statement-breakpoint
CREATE INDEX "webhook_deliveries_workspace_webhook_created_idx" ON "webhook_deliveries" USING btree ("workspace_id","webhook_id","created_at" DESC NULLS LAST);--> statement-breakpoint
CREATE INDEX "webhook_deliveries_pending_next_attempt_idx" ON "webhook_deliveries" USING btree ("next_attempt_at") WHERE "webhook_deliveries"."status" = 'pending';--> statement-breakpoint
CREATE INDEX "webhooks_workspace_active_archived_idx" ON "webhooks" USING btree ("workspace_id","active","archived_at");--> statement-breakpoint
CREATE UNIQUE INDEX "memberships_workspace_user_unique" ON "memberships" USING btree ("workspace_id","user_id");--> statement-breakpoint
CREATE INDEX "memberships_user_id_idx" ON "memberships" USING btree ("user_id");--> statement-breakpoint
CREATE INDEX "memberships_workspace_role_idx" ON "memberships" USING btree ("workspace_id","role");--> statement-breakpoint
CREATE UNIQUE INDEX "workspace_invitations_token_hash_unique" ON "workspace_invitations" USING btree ("token_hash");--> statement-breakpoint
CREATE UNIQUE INDEX "workspace_invitations_pending_email_unique" ON "workspace_invitations" USING btree ("workspace_id","email") WHERE "workspace_invitations"."accepted_at" IS NULL AND "workspace_invitations"."revoked_at" IS NULL;--> statement-breakpoint
CREATE INDEX "workspace_invitations_workspace_expires_idx" ON "workspace_invitations" USING btree ("workspace_id","expires_at");--> statement-breakpoint
CREATE UNIQUE INDEX "workspaces_slug_unique" ON "workspaces" USING btree ("slug");--> statement-breakpoint
CREATE INDEX "workspaces_archived_at_idx" ON "workspaces" USING btree ("archived_at");