-- Contraintes de la phase 4 (suivi), que Prisma ne sait pas exprimer.

-- Mesures : une forme par type, en unités entières. Les bornes sont des garde-fous de saisie (une virgule
-- oubliée), pas des seuils médicaux : elles ne disent jamais qu'une valeur est « bonne » ou « mauvaise ».
ALTER TABLE "measurements"
  ADD CONSTRAINT "measurements_shape_ck" CHECK (
    ("kind" = 'GLUCOSE' AND "value1" BETWEEN 10 AND 1500 AND "value2" IS NULL
       AND "context" IS NOT NULL AND "symptom_text" IS NULL)
    OR ("kind" = 'BLOOD_PRESSURE' AND "value1" BETWEEN 30 AND 300 AND "value2" BETWEEN 20 AND 200
       AND "value1" > "value2" AND "context" IS NULL AND "symptom_text" IS NULL)
    OR ("kind" = 'WEIGHT' AND "value1" BETWEEN 5 AND 5000 AND "value2" IS NULL
       AND "context" IS NULL AND "symptom_text" IS NULL)
    OR ("kind" = 'PULSE' AND "value1" BETWEEN 10 AND 300 AND "value2" IS NULL
       AND "context" IS NULL AND "symptom_text" IS NULL)
    OR ("kind" = 'TEMPERATURE' AND "value1" BETWEEN 250 AND 450 AND "value2" IS NULL
       AND "context" IS NULL AND "symptom_text" IS NULL)
    OR ("kind" = 'SYMPTOM' AND "value1" IS NULL AND "value2" IS NULL AND "context" IS NULL
       AND "symptom_text" IS NOT NULL AND char_length(btrim("symptom_text")) BETWEEN 1 AND 200)
  );

-- Seuils : saisis par le patient tels que donnés par le médecin. Jamais pour un symptôme, au moins une borne,
-- minimum <= maximum, et la seconde valeur seulement pour la tension.
ALTER TABLE "measurement_thresholds"
  ADD CONSTRAINT "measurement_thresholds_kind_ck" CHECK ("kind" <> 'SYMPTOM'),
  ADD CONSTRAINT "measurement_thresholds_scope_ck" CHECK (
    ("kind" = 'GLUCOSE' AND "scope" IN ('FASTING', 'AFTER_MEAL'))
    OR ("kind" <> 'GLUCOSE' AND "scope" = 'ANY')
  ),
  ADD CONSTRAINT "measurement_thresholds_bounds_ck" CHECK (
    ("min_1" IS NOT NULL OR "max_1" IS NOT NULL OR "min_2" IS NOT NULL OR "max_2" IS NOT NULL)
    AND ("min_1" IS NULL OR "max_1" IS NULL OR "min_1" <= "max_1")
    AND ("min_2" IS NULL OR "max_2" IS NULL OR "min_2" <= "max_2")
    AND ("kind" = 'BLOOD_PRESSURE' OR ("min_2" IS NULL AND "max_2" IS NULL))
    AND COALESCE("min_1", 0) >= 0 AND COALESCE("min_2", 0) >= 0
  ),
  ADD CONSTRAINT "measurement_thresholds_note_ck" CHECK ("note" IS NULL OR char_length("note") <= 200);

ALTER TABLE "emergency_contacts"
  ADD CONSTRAINT "emergency_contacts_name_ck" CHECK (char_length(btrim("name")) BETWEEN 1 AND 80);

-- Une carte active a toujours une date d'activation.
ALTER TABLE "emergency_cards"
  ADD CONSTRAINT "emergency_cards_active_ck" CHECK ("token_hash" IS NULL OR "activated_at" IS NOT NULL);

-- Lectures de la carte par un tiers : ajout seul, comme le journal d'accès.
CREATE OR REPLACE FUNCTION emergency_card_views_append_only() RETURNS trigger AS $$
BEGIN
  RAISE EXCEPTION 'emergency_card_views est en ajout seul';
END;
$$ LANGUAGE plpgsql;
CREATE TRIGGER "emergency_card_views_no_update" BEFORE UPDATE OR DELETE ON "emergency_card_views"
  FOR EACH ROW EXECUTE FUNCTION emergency_card_views_append_only();

-- Rendez-vous : au plus trois rappels, chacun entre 5 minutes et 30 jours avant.
ALTER TABLE "appointments"
  ADD CONSTRAINT "appointments_reminders_ck" CHECK (
    cardinality("reminder_offsets_min") <= 3
    AND 5 <= ALL ("reminder_offsets_min") AND 43200 >= ALL ("reminder_offsets_min")
  );
ALTER TABLE "appointment_reminders"
  ADD CONSTRAINT "appointment_reminders_offset_ck" CHECK ("offset_min" > 0);

-- Conseils : rien n'est validé ni publié sans professionnel identifié, source et date de révision.
ALTER TABLE "advice_articles"
  ADD CONSTRAINT "advice_slug_ck" CHECK ("slug" ~ '^[a-z0-9]+(-[a-z0-9]+)*$' AND char_length("slug") <= 80),
  ADD CONSTRAINT "advice_paragraphs_ck" CHECK (
    cardinality("paragraphs") <= 40
    AND ("status" = 'DRAFT' OR cardinality("paragraphs") >= 1)
  ),
  ADD CONSTRAINT "advice_validated_ck" CHECK (
    "status" NOT IN ('VALIDATED', 'PUBLISHED')
    OR ("reviewer_name" IS NOT NULL AND "reviewer_title" IS NOT NULL
        AND "source" IS NOT NULL AND "reviewed_on" IS NOT NULL)
  ),
  ADD CONSTRAINT "advice_published_ck" CHECK ("status" <> 'PUBLISHED' OR "published_at" IS NOT NULL);

-- Rapports : période valide et fichier présent quand le rapport est prêt.
ALTER TABLE "reports"
  ADD CONSTRAINT "reports_period_ck" CHECK ("from_date" <= "to_date" AND "to_date" - "from_date" <= 366),
  ADD CONSTRAINT "reports_ready_ck" CHECK ("status" <> 'READY' OR "storage_key" IS NOT NULL);
