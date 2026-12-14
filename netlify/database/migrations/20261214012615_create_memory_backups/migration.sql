CREATE TABLE "memory_backups" (
	"owner_id" text PRIMARY KEY,
	"encrypted_backup" text NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
