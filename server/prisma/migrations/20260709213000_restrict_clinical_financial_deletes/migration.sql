-- Preserve clinical and financial records when parent rows are deleted.
ALTER TABLE "public"."Patient"
  DROP CONSTRAINT "Patient_ownerId_fkey",
  ADD CONSTRAINT "Patient_ownerId_fkey"
    FOREIGN KEY ("ownerId") REFERENCES "public"."Owner"("id")
    ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "public"."MedicalRecord"
  DROP CONSTRAINT "MedicalRecord_patientId_fkey",
  ADD CONSTRAINT "MedicalRecord_patientId_fkey"
    FOREIGN KEY ("patientId") REFERENCES "public"."Patient"("id")
    ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "public"."Appointment"
  DROP CONSTRAINT "Appointment_patientId_fkey",
  ADD CONSTRAINT "Appointment_patientId_fkey"
    FOREIGN KEY ("patientId") REFERENCES "public"."Patient"("id")
    ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "public"."Bill"
  DROP CONSTRAINT "Bill_ownerId_fkey",
  ADD CONSTRAINT "Bill_ownerId_fkey"
    FOREIGN KEY ("ownerId") REFERENCES "public"."Owner"("id")
    ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "public"."Bill"
  DROP CONSTRAINT "Bill_patientId_fkey",
  ADD CONSTRAINT "Bill_patientId_fkey"
    FOREIGN KEY ("patientId") REFERENCES "public"."Patient"("id")
    ON DELETE RESTRICT ON UPDATE CASCADE;
