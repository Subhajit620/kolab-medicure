-- Add nullable email column to Account for Doctor & Patient password recovery
ALTER TABLE "Account" ADD COLUMN IF NOT EXISTS "email" TEXT;

CREATE UNIQUE INDEX IF NOT EXISTS "Account_email_key" ON "Account"("email");
