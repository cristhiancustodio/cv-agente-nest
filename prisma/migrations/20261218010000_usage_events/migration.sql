-- CreateEnum
CREATE TYPE "usage_status" AS ENUM ('answered', 'limited', 'error');

-- AlterTable
ALTER TABLE "messages" DROP COLUMN "tokens_in",
DROP COLUMN "tokens_out";

-- CreateTable
CREATE TABLE "usage_events" (
    "id" TEXT NOT NULL,
    "channel" "channel" NOT NULL,
    "user_hash" TEXT NOT NULL,
    "status" "usage_status" NOT NULL,
    "model" TEXT,
    "tokens_in" INTEGER,
    "tokens_out" INTEGER,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "usage_events_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "usage_events_channel_created_at_idx" ON "usage_events"("channel", "created_at");

-- CreateIndex
CREATE INDEX "usage_events_user_hash_created_at_idx" ON "usage_events"("user_hash", "created_at");


-- Seguridad (Supabase): cerrada para la Data API, igual que las demás tablas.
-- Los permisos para anon/authenticated ya no se dan por defecto
-- (migración lock_public_schema); RLS es la segunda barrera.
ALTER TABLE "usage_events" ENABLE ROW LEVEL SECURITY;
