-- CreateTable ScenarioState
CREATE TABLE "ScenarioState" (
    "id" TEXT NOT NULL DEFAULT 'active',
    "activeScenarioCode" TEXT NOT NULL DEFAULT 'STANDARD',
    "versionTag" TEXT NOT NULL DEFAULT '2.0.0-standard',
    "paramsJson" JSONB,
    "updatedById" TEXT,
    "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "ScenarioState_pkey" PRIMARY KEY ("id")
);

-- CreateTable ScenarioHistory
CREATE TABLE "ScenarioHistory" (
    "id" TEXT NOT NULL,
    "fromScenario" TEXT NOT NULL,
    "toScenario" TEXT NOT NULL,
    "actorId" TEXT,
    "notes" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "ScenarioHistory_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "ScenarioHistory_createdAt_idx" ON "ScenarioHistory"("createdAt");

-- AddForeignKey
ALTER TABLE "ScenarioHistory" ADD CONSTRAINT "ScenarioHistory_actorId_fkey"
  FOREIGN KEY ("actorId") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;
