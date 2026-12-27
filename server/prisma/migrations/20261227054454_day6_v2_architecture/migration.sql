-- CreateExtension
CREATE EXTENSION IF NOT EXISTS "pg_trgm";

-- CreateEnum
CREATE TYPE "EmbeddingStatus" AS ENUM ('pending', 'processing', 'ready', 'failed');

-- CreateEnum
CREATE TYPE "ConfidenceTier" AS ENUM ('strong', 'likely', 'possible');

-- CreateEnum
CREATE TYPE "JobStatus" AS ENUM ('pending', 'processing', 'completed', 'failed', 'dead');

-- AlterEnum
ALTER TYPE "ClaimStatus" ADD VALUE 'needs_info';

-- AlterTable
ALTER TABLE "claims" ADD COLUMN     "clarification_answer" TEXT,
ADD COLUMN     "clarification_question" TEXT,
ADD COLUMN     "clarification_requested_at" TIMESTAMP(3),
ADD COLUMN     "handoff_attempts" INTEGER NOT NULL DEFAULT 0,
ADD COLUMN     "handoff_code_enc" TEXT,
ADD COLUMN     "handoff_code_hash" TEXT,
ADD COLUMN     "handoff_verified_at" TIMESTAMP(3);

-- AlterTable
ALTER TABLE "items" ADD COLUMN     "color_signature" JSONB,
ADD COLUMN     "embedding_error" TEXT,
ADD COLUMN     "embedding_status" "EmbeddingStatus" NOT NULL DEFAULT 'pending',
ADD COLUMN     "image_embedding" vector(512),
ADD COLUMN     "occurred_at" TIMESTAMP(3),
ADD COLUMN     "quarantined" BOOLEAN NOT NULL DEFAULT false,
ADD COLUMN     "text_embedding" vector(512),
ADD COLUMN     "zone_id" TEXT;

-- AlterTable
ALTER TABLE "matches" ADD COLUMN     "confidence_tier" "ConfidenceTier" NOT NULL DEFAULT 'possible',
ADD COLUMN     "match_reasons" JSONB;

-- CreateTable
CREATE TABLE "background_jobs" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "type" TEXT NOT NULL,
    "payload" JSONB NOT NULL,
    "status" "JobStatus" NOT NULL DEFAULT 'pending',
    "attempts" INTEGER NOT NULL DEFAULT 0,
    "max_attempts" INTEGER NOT NULL DEFAULT 3,
    "run_after" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "locked_at" TIMESTAMP(3),
    "last_error" TEXT,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "background_jobs_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "match_feedback" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "match_id" UUID NOT NULL,
    "user_id" UUID NOT NULL,
    "reason" TEXT NOT NULL,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "match_feedback_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "item_events" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "item_id" UUID NOT NULL,
    "actor_id" UUID,
    "event_type" TEXT NOT NULL,
    "metadata" JSONB,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "item_events_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "notifications" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "user_id" UUID NOT NULL,
    "type" TEXT NOT NULL,
    "title" TEXT NOT NULL,
    "body" TEXT NOT NULL,
    "link" TEXT,
    "read_at" TIMESTAMP(3),
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "notifications_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "item_reports" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "item_id" UUID NOT NULL,
    "reporter_id" UUID NOT NULL,
    "reason" TEXT NOT NULL,
    "notes" TEXT,
    "status" TEXT NOT NULL DEFAULT 'open',
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "item_reports_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "match_feedback_match_id_idx" ON "match_feedback"("match_id");

-- CreateIndex
CREATE INDEX "item_events_item_id_idx" ON "item_events"("item_id");

-- CreateIndex
CREATE INDEX "notifications_user_id_idx" ON "notifications"("user_id");

-- CreateIndex
CREATE UNIQUE INDEX "item_reports_item_id_reporter_id_key" ON "item_reports"("item_id", "reporter_id");

-- AddForeignKey
ALTER TABLE "match_feedback" ADD CONSTRAINT "match_feedback_match_id_fkey" FOREIGN KEY ("match_id") REFERENCES "matches"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "match_feedback" ADD CONSTRAINT "match_feedback_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "item_events" ADD CONSTRAINT "item_events_item_id_fkey" FOREIGN KEY ("item_id") REFERENCES "items"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "item_events" ADD CONSTRAINT "item_events_actor_id_fkey" FOREIGN KEY ("actor_id") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "notifications" ADD CONSTRAINT "notifications_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "item_reports" ADD CONSTRAINT "item_reports_item_id_fkey" FOREIGN KEY ("item_id") REFERENCES "items"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "item_reports" ADD CONSTRAINT "item_reports_reporter_id_fkey" FOREIGN KEY ("reporter_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- Backfill legacy embeddings on existing items
UPDATE "items"
SET "image_embedding" = CASE WHEN "image_url" IS NOT NULL AND "image_embedding" IS NULL THEN "embedding" ELSE "image_embedding" END,
    "text_embedding" = CASE WHEN "image_url" IS NULL AND "text_embedding" IS NULL THEN "embedding" ELSE "text_embedding" END,
    "embedding_status" = CASE WHEN "embedding" IS NOT NULL THEN 'ready'::"EmbeddingStatus" ELSE "embedding_status" END
WHERE "embedding" IS NOT NULL;

-- HNSW, pg_trgm GIN, and durable queue partial indexes
CREATE INDEX IF NOT EXISTS idx_items_image_embedding_hnsw
  ON "items" USING hnsw ("image_embedding" vector_cosine_ops);
CREATE INDEX IF NOT EXISTS idx_items_text_embedding_hnsw
  ON "items" USING hnsw ("text_embedding" vector_cosine_ops);
CREATE INDEX IF NOT EXISTS idx_items_title_trgm
  ON "items" USING gin ("title" gin_trgm_ops);
CREATE INDEX IF NOT EXISTS idx_items_description_trgm
  ON "items" USING gin ("description" gin_trgm_ops);
CREATE INDEX IF NOT EXISTS idx_background_jobs_pending
  ON "background_jobs" ("status", "run_after")
  WHERE "status" IN ('pending', 'failed');
