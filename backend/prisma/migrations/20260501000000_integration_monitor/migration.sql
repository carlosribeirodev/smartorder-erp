-- CreateEnum
CREATE TYPE "IntegrationDirection" AS ENUM ('OUTBOUND', 'INBOUND');
CREATE TYPE "IntegrationFormat" AS ENUM ('JSON', 'XML');
CREATE TYPE "IntegrationStatus" AS ENUM ('PENDING', 'PROCESSING', 'PROCESSED', 'FAILED', 'DEAD_LETTER');

-- CreateTable IntegrationMessage
CREATE TABLE "IntegrationMessage" (
    "id" TEXT NOT NULL,
    "code" TEXT NOT NULL,
    "correlationId" TEXT NOT NULL,
    "idempotencyKey" TEXT NOT NULL,
    "queueName" TEXT NOT NULL,
    "eventType" TEXT NOT NULL,
    "direction" "IntegrationDirection" NOT NULL DEFAULT 'OUTBOUND',
    "payloadFormat" "IntegrationFormat" NOT NULL DEFAULT 'JSON',
    "payloadBody" TEXT NOT NULL,
    "responseBody" TEXT,
    "status" "IntegrationStatus" NOT NULL DEFAULT 'PENDING',
    "attemptCount" INTEGER NOT NULL DEFAULT 1,
    "maxAttempts" INTEGER NOT NULL DEFAULT 3,
    "lastError" TEXT,
    "relatedEntityType" TEXT,
    "relatedEntityCode" TEXT,
    "processedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "IntegrationMessage_pkey" PRIMARY KEY ("id")
);

-- CreateTable IntegrationLog
CREATE TABLE "IntegrationLog" (
    "id" TEXT NOT NULL,
    "messageId" TEXT NOT NULL,
    "correlationId" TEXT NOT NULL,
    "level" TEXT NOT NULL DEFAULT 'INFO',
    "step" TEXT NOT NULL,
    "details" TEXT NOT NULL,
    "actorId" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "IntegrationLog_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "IntegrationMessage_code_key" ON "IntegrationMessage"("code");
CREATE UNIQUE INDEX "IntegrationMessage_idempotencyKey_key" ON "IntegrationMessage"("idempotencyKey");
CREATE INDEX "IntegrationMessage_queueName_status_idx" ON "IntegrationMessage"("queueName", "status");
CREATE INDEX "IntegrationMessage_correlationId_idx" ON "IntegrationMessage"("correlationId");
CREATE INDEX "IntegrationLog_messageId_createdAt_idx" ON "IntegrationLog"("messageId", "createdAt");
CREATE INDEX "IntegrationLog_correlationId_createdAt_idx" ON "IntegrationLog"("correlationId", "createdAt");

-- AddForeignKey
ALTER TABLE "IntegrationLog" ADD CONSTRAINT "IntegrationLog_messageId_fkey"
  FOREIGN KEY ("messageId") REFERENCES "IntegrationMessage"("id") ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "IntegrationLog" ADD CONSTRAINT "IntegrationLog_actorId_fkey"
  FOREIGN KEY ("actorId") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;
