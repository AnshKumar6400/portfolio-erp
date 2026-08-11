-- Client project transparency portal: project/milestone client fields,
-- deliverables (+ download audit) and project updates.

DO $$ BEGIN
 CREATE TYPE "public"."app_deliverable_kind" AS ENUM('gerber', 'step', 'glb', 'kicad', 'pdf', 'image', 'document');
EXCEPTION WHEN duplicate_object THEN null; END $$;--> statement-breakpoint
DO $$ BEGIN
 CREATE TYPE "public"."app_deliverable_status" AS ENUM('draft', 'published', 'archived');
EXCEPTION WHEN duplicate_object THEN null; END $$;--> statement-breakpoint

-- in-app notification feed channel (rows that surface in the bell/inbox)
ALTER TYPE "public"."app_notification_channel" ADD VALUE IF NOT EXISTS 'inapp';--> statement-breakpoint

ALTER TABLE "app_project" ADD COLUMN IF NOT EXISTS "organization_id" uuid;--> statement-breakpoint
ALTER TABLE "app_project" ADD COLUMN IF NOT EXISTS "description" text;--> statement-breakpoint
ALTER TABLE "app_project" ADD COLUMN IF NOT EXISTS "percent_complete" integer DEFAULT 0 NOT NULL;--> statement-breakpoint
ALTER TABLE "app_project" ADD COLUMN IF NOT EXISTS "client_visible" boolean DEFAULT false NOT NULL;--> statement-breakpoint

ALTER TABLE "app_project_milestone" ADD COLUMN IF NOT EXISTS "description" text;--> statement-breakpoint
ALTER TABLE "app_project_milestone" ADD COLUMN IF NOT EXISTS "sort_order" integer DEFAULT 0 NOT NULL;--> statement-breakpoint
ALTER TABLE "app_project_milestone" ADD COLUMN IF NOT EXISTS "client_visible" boolean DEFAULT true NOT NULL;--> statement-breakpoint

CREATE TABLE IF NOT EXISTS "app_deliverable" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"org_id" uuid NOT NULL,
	"project_id" uuid NOT NULL,
	"milestone_id" uuid,
	"organization_id" uuid,
	"title" varchar(255) NOT NULL,
	"kind" "public"."app_deliverable_kind" DEFAULT 'document' NOT NULL,
	"storage_path" text NOT NULL,
	"preview_path" text,
	"file_name" varchar(255) NOT NULL,
	"file_size" integer,
	"content_type" varchar(128),
	"version" integer DEFAULT 1 NOT NULL,
	"status" "public"."app_deliverable_status" DEFAULT 'draft' NOT NULL,
	"client_visible" boolean DEFAULT true NOT NULL,
	"uploaded_by" text,
	"created_at" timestamp DEFAULT now() NOT NULL,
	"updated_at" timestamp DEFAULT now() NOT NULL
);--> statement-breakpoint

CREATE TABLE IF NOT EXISTS "app_deliverable_download" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"deliverable_id" uuid NOT NULL,
	"user_id" text,
	"organization_id" uuid,
	"ip" varchar(64),
	"user_agent" text,
	"downloaded_at" timestamp DEFAULT now() NOT NULL
);--> statement-breakpoint

CREATE TABLE IF NOT EXISTS "app_project_update" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"org_id" uuid NOT NULL,
	"project_id" uuid NOT NULL,
	"milestone_id" uuid,
	"title" varchar(255) NOT NULL,
	"body" text,
	"client_visible" boolean DEFAULT true NOT NULL,
	"author_user_id" text,
	"created_at" timestamp DEFAULT now() NOT NULL
);--> statement-breakpoint

DO $$ BEGIN
 ALTER TABLE "app_project" ADD CONSTRAINT "app_project_organization_id_app_organization_id_fk" FOREIGN KEY ("organization_id") REFERENCES "public"."app_organization"("id") ON DELETE no action ON UPDATE no action;
EXCEPTION WHEN duplicate_object THEN null; END $$;--> statement-breakpoint
DO $$ BEGIN
 ALTER TABLE "app_deliverable" ADD CONSTRAINT "app_deliverable_org_id_app_org_id_fk" FOREIGN KEY ("org_id") REFERENCES "public"."app_org"("id") ON DELETE no action ON UPDATE no action;
EXCEPTION WHEN duplicate_object THEN null; END $$;--> statement-breakpoint
DO $$ BEGIN
 ALTER TABLE "app_deliverable" ADD CONSTRAINT "app_deliverable_project_id_app_project_id_fk" FOREIGN KEY ("project_id") REFERENCES "public"."app_project"("id") ON DELETE cascade ON UPDATE no action;
EXCEPTION WHEN duplicate_object THEN null; END $$;--> statement-breakpoint
DO $$ BEGIN
 ALTER TABLE "app_deliverable" ADD CONSTRAINT "app_deliverable_milestone_id_app_project_milestone_id_fk" FOREIGN KEY ("milestone_id") REFERENCES "public"."app_project_milestone"("id") ON DELETE set null ON UPDATE no action;
EXCEPTION WHEN duplicate_object THEN null; END $$;--> statement-breakpoint
DO $$ BEGIN
 ALTER TABLE "app_deliverable" ADD CONSTRAINT "app_deliverable_organization_id_app_organization_id_fk" FOREIGN KEY ("organization_id") REFERENCES "public"."app_organization"("id") ON DELETE no action ON UPDATE no action;
EXCEPTION WHEN duplicate_object THEN null; END $$;--> statement-breakpoint
DO $$ BEGIN
 ALTER TABLE "app_deliverable" ADD CONSTRAINT "app_deliverable_uploaded_by_user_id_fk" FOREIGN KEY ("uploaded_by") REFERENCES "public"."user"("id") ON DELETE no action ON UPDATE no action;
EXCEPTION WHEN duplicate_object THEN null; END $$;--> statement-breakpoint
DO $$ BEGIN
 ALTER TABLE "app_deliverable_download" ADD CONSTRAINT "app_deliverable_download_deliverable_id_app_deliverable_id_fk" FOREIGN KEY ("deliverable_id") REFERENCES "public"."app_deliverable"("id") ON DELETE cascade ON UPDATE no action;
EXCEPTION WHEN duplicate_object THEN null; END $$;--> statement-breakpoint
DO $$ BEGIN
 ALTER TABLE "app_deliverable_download" ADD CONSTRAINT "app_deliverable_download_user_id_user_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."user"("id") ON DELETE no action ON UPDATE no action;
EXCEPTION WHEN duplicate_object THEN null; END $$;--> statement-breakpoint
DO $$ BEGIN
 ALTER TABLE "app_deliverable_download" ADD CONSTRAINT "app_deliverable_download_organization_id_app_organization_id_fk" FOREIGN KEY ("organization_id") REFERENCES "public"."app_organization"("id") ON DELETE no action ON UPDATE no action;
EXCEPTION WHEN duplicate_object THEN null; END $$;--> statement-breakpoint
DO $$ BEGIN
 ALTER TABLE "app_project_update" ADD CONSTRAINT "app_project_update_org_id_app_org_id_fk" FOREIGN KEY ("org_id") REFERENCES "public"."app_org"("id") ON DELETE no action ON UPDATE no action;
EXCEPTION WHEN duplicate_object THEN null; END $$;--> statement-breakpoint
DO $$ BEGIN
 ALTER TABLE "app_project_update" ADD CONSTRAINT "app_project_update_project_id_app_project_id_fk" FOREIGN KEY ("project_id") REFERENCES "public"."app_project"("id") ON DELETE cascade ON UPDATE no action;
EXCEPTION WHEN duplicate_object THEN null; END $$;--> statement-breakpoint
DO $$ BEGIN
 ALTER TABLE "app_project_update" ADD CONSTRAINT "app_project_update_milestone_id_app_project_milestone_id_fk" FOREIGN KEY ("milestone_id") REFERENCES "public"."app_project_milestone"("id") ON DELETE set null ON UPDATE no action;
EXCEPTION WHEN duplicate_object THEN null; END $$;--> statement-breakpoint
DO $$ BEGIN
 ALTER TABLE "app_project_update" ADD CONSTRAINT "app_project_update_author_user_id_user_id_fk" FOREIGN KEY ("author_user_id") REFERENCES "public"."user"("id") ON DELETE no action ON UPDATE no action;
EXCEPTION WHEN duplicate_object THEN null; END $$;--> statement-breakpoint

CREATE INDEX IF NOT EXISTS "idx_app_project_organization" ON "app_project" ("organization_id");--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "idx_app_deliverable_project" ON "app_deliverable" ("project_id");--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "idx_app_deliverable_org" ON "app_deliverable" ("organization_id");--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "idx_app_deliverable_download_deliverable" ON "app_deliverable_download" ("deliverable_id");--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "idx_app_project_update_project" ON "app_project_update" ("project_id");--> statement-breakpoint

ALTER TABLE "app_deliverable" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "app_deliverable_download" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "app_project_update" ENABLE ROW LEVEL SECURITY;
