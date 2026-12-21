-- CreateTable
CREATE TABLE "channel_access" (
    "id" TEXT NOT NULL,
    "channel" "channel" NOT NULL,
    "external_user_id" TEXT NOT NULL,
    "phone_hash" TEXT NOT NULL,
    "activated_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "revoked_at" TIMESTAMPTZ(3),

    CONSTRAINT "channel_access_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "channel_access_channel_phone_hash_idx" ON "channel_access"("channel", "phone_hash");

-- CreateIndex
CREATE UNIQUE INDEX "channel_access_channel_external_user_id_key" ON "channel_access"("channel", "external_user_id");


-- Seguridad (Supabase): cerrada para la Data API, igual que las demás tablas.
ALTER TABLE "channel_access" ENABLE ROW LEVEL SECURITY;
