-- Contraintes de la phase 3 (proches et demandes d'aide), que Prisma ne sait pas exprimer.

-- Un patient ne peut pas être son propre proche ; un seul lien en cours (invité ou actif) par couple.
ALTER TABLE "care_relationships"
  ADD CONSTRAINT "care_relationships_not_self_ck" CHECK ("patient_id" <> "caregiver_id"),
  ADD CONSTRAINT "care_relationships_rank_ck" CHECK ("escalation_rank" >= 1 AND "escalation_rank" <= 20),
  ADD CONSTRAINT "care_relationships_accepted_ck" CHECK ("status" <> 'ACTIVE' OR "accepted_at" IS NOT NULL);
CREATE UNIQUE INDEX "care_relationships_open_pair_uq"
  ON "care_relationships" ("patient_id", "caregiver_id")
  WHERE "status" IN ('INVITED', 'ACTIVE');

-- Une alerte « prise non confirmée » par prise, une demande d'aide porte son type.
ALTER TABLE "care_alerts"
  ADD CONSTRAINT "care_alerts_kind_ck" CHECK (
    ("kind" = 'INTAKE_UNCONFIRMED' AND "intake_id" IS NOT NULL AND "help_kind" IS NULL)
    OR ("kind" = 'HELP' AND "help_kind" IS NOT NULL AND "intake_id" IS NULL)
  ),
  ADD CONSTRAINT "care_alerts_rank_ck" CHECK ("current_rank" >= 0),
  ADD CONSTRAINT "care_alerts_location_ck" CHECK (
    ("location_encrypted" IS NULL) = ("location_expires_at" IS NULL)
  );
CREATE UNIQUE INDEX "care_alerts_intake_once_uq"
  ON "care_alerts" ("intake_id") WHERE "intake_id" IS NOT NULL;

-- Délais d'escalade raisonnables (minutes).
ALTER TABLE "patient_profiles"
  ADD CONSTRAINT "patient_profiles_help_escalation_ck" CHECK ("help_escalation_after_min" BETWEEN 1 AND 120),
  ADD CONSTRAINT "patient_profiles_missed_escalation_ck" CHECK ("missed_escalation_after_min" BETWEEN 1 AND 240);

-- Journal d'accès en ajout seul : aucune modification, aucune suppression (sauf à la fermeture du compte, par cascade logique côté application).
CREATE OR REPLACE FUNCTION data_access_log_append_only() RETURNS trigger AS $$
BEGIN
  RAISE EXCEPTION 'data_access_log est en ajout seul';
END;
$$ LANGUAGE plpgsql;
CREATE TRIGGER "data_access_log_no_update" BEFORE UPDATE OR DELETE ON "data_access_log"
  FOR EACH ROW EXECUTE FUNCTION data_access_log_append_only();

-- Un jeton d'invitation ne vaut que pour un patient, et une seule fois.
ALTER TABLE "care_invite_tokens"
  ADD CONSTRAINT "care_invite_tokens_used_ck" CHECK (("used_at" IS NULL) = ("used_by" IS NULL));
