ALTER TABLE "players" ADD COLUMN "fitting" jsonb DEFAULT '[]'::jsonb NOT NULL;--> statement-breakpoint
ALTER TABLE "players" ADD COLUMN "stations" jsonb DEFAULT '{}'::jsonb NOT NULL;