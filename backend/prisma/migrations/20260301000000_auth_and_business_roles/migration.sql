-- AlterEnum (additive, preserves existing rows)
ALTER TYPE "UserRole" ADD VALUE IF NOT EXISTS 'BUYER_STOCK';
ALTER TYPE "UserRole" ADD VALUE IF NOT EXISTS 'ERP_ADMIN';

-- AlterTable User (additive columns, preserves existing accounts without data loss)
ALTER TABLE "User"
  ADD COLUMN IF NOT EXISTS "passwordHash" TEXT,
  ADD COLUMN IF NOT EXISTS "isActive" BOOLEAN NOT NULL DEFAULT true,
  ADD COLUMN IF NOT EXISTS "mustChangePassword" BOOLEAN NOT NULL DEFAULT false;
