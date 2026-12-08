-- Deduplicate any existing duplicate slots before adding uniqueness constraint
DELETE FROM "Slot" a
USING "Slot" b
WHERE a."id" > b."id"
  AND a."doctorId" = b."doctorId"
  AND a."start" = b."start"
  AND a."mode" = b."mode"
  AND a."status" = 'AVAILABLE'
  AND NOT EXISTS (SELECT 1 FROM "Appointment" ap WHERE ap."slotId" = a."id");

-- Enforce slot uniqueness per (doctorId, start, mode)
CREATE UNIQUE INDEX IF NOT EXISTS "Slot_doctorId_start_mode_key" ON "Slot"("doctorId", "start", "mode");

-- Restore Appointment.slotId index and add lookup indexes
CREATE INDEX IF NOT EXISTS "Appointment_slotId_idx" ON "Appointment"("slotId");
CREATE INDEX IF NOT EXISTS "Payment_gatewayOrderId_idx" ON "Payment"("gatewayOrderId");
CREATE INDEX IF NOT EXISTS "Document_fileUrl_idx" ON "Document"("fileUrl");
CREATE INDEX IF NOT EXISTS "Query_attachmentUrl_idx" ON "Query"("attachmentUrl");
