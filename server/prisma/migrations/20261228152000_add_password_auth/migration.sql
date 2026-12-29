-- Add loginId and passwordHash to Account for register & password-based login
ALTER TABLE "Account" ADD COLUMN IF NOT EXISTS "loginId" TEXT;
ALTER TABLE "Account" ADD COLUMN IF NOT EXISTS "passwordHash" TEXT;

CREATE UNIQUE INDEX IF NOT EXISTS "Account_loginId_key" ON "Account"("loginId");
