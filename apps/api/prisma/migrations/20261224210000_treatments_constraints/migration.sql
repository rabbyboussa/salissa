-- Contraintes de la phase 2 : ce que Prisma n'exprime pas (CHECK, index partiels, journal en ajout seul).

-- ── Réglages de rappel : délais strictement croissants, bornés
ALTER TABLE "patient_profiles"
  ADD CONSTRAINT "patient_profiles_reminder_delays_chk"
  CHECK ("second_reminder_after_min" > 0
     AND "second_reminder_after_min" < "sms_after_min"
     AND "sms_after_min" < "missed_after_min"
     AND "missed_after_min" <= 240);

-- ── Traitements
ALTER TABLE "treatments"
  ADD CONSTRAINT "treatments_quantity_chk" CHECK ("quantity_per_intake" > 0),
  ADD CONSTRAINT "treatments_dates_chk" CHECK ("ends_on" IS NULL OR "ends_on" >= "starts_on"),
  ADD CONSTRAINT "treatments_stock_chk" CHECK ("stock_quantity" IS NULL OR "stock_quantity" >= 0),
  ADD CONSTRAINT "treatments_text_chk" CHECK (
    char_length("name") BETWEEN 1 AND 120
    AND char_length("form") BETWEEN 1 AND 40
    AND char_length("dosage_text") BETWEEN 1 AND 60
    AND ("instructions" IS NULL OR char_length("instructions") <= 500));

-- ── Horaires : cohérence entre le type et ses champs
ALTER TABLE "treatment_schedules"
  ADD CONSTRAINT "treatment_schedules_times_format_chk" CHECK (
    cardinality("local_times") <= 24
    AND (cardinality("local_times") = 0
         OR array_to_string("local_times", ',') ~ '^(([01][0-9]|2[0-3]):[0-5][0-9])(,([01][0-9]|2[0-3]):[0-5][0-9])*$')),
  ADD CONSTRAINT "treatment_schedules_kind_chk" CHECK (
    CASE "kind"
      WHEN 'DAILY' THEN cardinality("local_times") >= 1
        AND cardinality("weekdays") = 0 AND "interval_days" IS NULL AND "interval_hours" IS NULL
      WHEN 'WEEKDAYS' THEN cardinality("local_times") >= 1
        AND cardinality("weekdays") BETWEEN 1 AND 7 AND "weekdays" <@ ARRAY[1,2,3,4,5,6,7]
        AND "interval_days" IS NULL AND "interval_hours" IS NULL
      WHEN 'EVERY_X_DAYS' THEN cardinality("local_times") >= 1
        AND cardinality("weekdays") = 0 AND "interval_days" BETWEEN 2 AND 365 AND "interval_hours" IS NULL
      WHEN 'EVERY_X_HOURS' THEN cardinality("local_times") = 1
        AND cardinality("weekdays") = 0 AND "interval_hours" BETWEEN 1 AND 48 AND "interval_days" IS NULL
      WHEN 'AS_NEEDED' THEN cardinality("local_times") = 0
        AND cardinality("weekdays") = 0 AND "interval_days" IS NULL AND "interval_hours" IS NULL
    END),
  ADD CONSTRAINT "treatment_schedules_validity_chk" CHECK ("valid_to" IS NULL OR "valid_to" > "valid_from");

-- Un seul horaire en vigueur par traitement.
CREATE UNIQUE INDEX "treatment_schedules_current_uq" ON "treatment_schedules" ("treatment_id") WHERE "valid_to" IS NULL;

-- ── Prises
ALTER TABLE "intakes"
  ADD CONSTRAINT "intakes_scheduled_chk" CHECK (
    ("as_needed" AND "scheduled_at" IS NULL) OR (NOT "as_needed" AND "scheduled_at" IS NOT NULL)),
  ADD CONSTRAINT "intakes_taken_at_chk" CHECK ("status" <> 'TAKEN' OR "taken_at" IS NOT NULL),
  ADD CONSTRAINT "intakes_late_chk" CHECK (NOT "late" OR "status" = 'TAKEN'),
  ADD CONSTRAINT "intakes_stage_chk" CHECK ("reminder_stage" BETWEEN 0 AND 4),
  ADD CONSTRAINT "intakes_quantity_chk" CHECK ("quantity" > 0),
  ADD CONSTRAINT "intakes_reason_chk" CHECK ("skip_reason" IS NULL OR char_length("skip_reason") <= 200);

-- Parcours du worker : prises encore ouvertes, par heure prévue.
CREATE INDEX "intakes_open_due_idx" ON "intakes" ("scheduled_at")
  WHERE "status" IN ('PLANNED', 'POSTPONED') AND "reminder_stage" < 4;

-- ── Journal des prises : ajout seul (les suppressions en cascade restent possibles)
CREATE FUNCTION "intake_events_no_update"() RETURNS trigger AS $$
BEGIN
  RAISE EXCEPTION 'intake_events est en ajout seul';
END;
$$ LANGUAGE plpgsql;

CREATE TRIGGER "intake_events_no_update" BEFORE UPDATE ON "intake_events"
  FOR EACH ROW EXECUTE FUNCTION "intake_events_no_update"();

-- ── Notifications : un seul envoi par prise, type et canal
CREATE UNIQUE INDEX "notifications_intake_once_uq"
  ON "notifications" ("intake_id", "kind", "channel") WHERE "intake_id" IS NOT NULL;
CREATE UNIQUE INDEX "notifications_renewal_once_uq"
  ON "notifications" ("treatment_id", "kind", "channel", (date_trunc('day', "created_at" AT TIME ZONE 'UTC')))
  WHERE "treatment_id" IS NOT NULL AND "kind" = 'RENEWAL';
