-- CreateEnum
CREATE TYPE "care_status" AS ENUM ('INVITED', 'ACTIVE', 'REVOKED', 'DECLINED');

-- CreateEnum
CREATE TYPE "care_initiator" AS ENUM ('PATIENT', 'CAREGIVER');

-- CreateEnum
CREATE TYPE "care_permission" AS ENUM ('VIEW_INTAKES', 'RECEIVE_ALERTS', 'VIEW_MEASURES', 'VIEW_APPOINTMENTS', 'MANAGE_TREATMENTS', 'PAY');

-- CreateEnum
CREATE TYPE "alert_kind" AS ENUM ('INTAKE_UNCONFIRMED', 'HELP');

-- CreateEnum
CREATE TYPE "help_kind" AS ENUM ('FEEL_UNWELL', 'NO_MEDICATION', 'CANNOT_USE_APP', 'CALL_ME');

-- CreateEnum
CREATE TYPE "alert_status" AS ENUM ('OPEN', 'ANSWERED', 'EXHAUSTED', 'CLOSED');

-- CreateEnum
CREATE TYPE "delivery_response" AS ENUM ('SEEN', 'HANDLING');

-- AlterTable
ALTER TABLE "intake_events" ADD COLUMN     "actor_user_id" UUID;

-- AlterTable
ALTER TABLE "patient_profiles" ADD COLUMN     "help_escalation_after_min" INTEGER NOT NULL DEFAULT 10,
ADD COLUMN     "missed_escalation_after_min" INTEGER NOT NULL DEFAULT 20;

-- CreateTable
CREATE TABLE "care_relationships" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "patient_id" UUID NOT NULL,
    "caregiver_id" UUID NOT NULL,
    "status" "care_status" NOT NULL DEFAULT 'INVITED',
    "initiated_by" "care_initiator" NOT NULL,
    "escalation_rank" INTEGER NOT NULL DEFAULT 1,
    "accepted_at" TIMESTAMPTZ(6),
    "ended_at" TIMESTAMPTZ(6),
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL,

    CONSTRAINT "care_relationships_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "care_permission_grants" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "relationship_id" UUID NOT NULL,
    "permission" "care_permission" NOT NULL,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL,

    CONSTRAINT "care_permission_grants_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "care_invite_tokens" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "patient_id" UUID NOT NULL,
    "token_hash" TEXT NOT NULL,
    "permissions" "care_permission"[],
    "expires_at" TIMESTAMPTZ(6) NOT NULL,
    "used_at" TIMESTAMPTZ(6),
    "used_by" UUID,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL,

    CONSTRAINT "care_invite_tokens_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "data_access_log" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "patient_id" UUID NOT NULL,
    "actor_id" UUID NOT NULL,
    "action" TEXT NOT NULL,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL,

    CONSTRAINT "data_access_log_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "care_alerts" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "patient_id" UUID NOT NULL,
    "kind" "alert_kind" NOT NULL,
    "help_kind" "help_kind",
    "intake_id" UUID,
    "client_request_id" UUID,
    "status" "alert_status" NOT NULL DEFAULT 'OPEN',
    "current_rank" INTEGER NOT NULL DEFAULT 0,
    "next_escalation_at" TIMESTAMPTZ(6),
    "location_encrypted" TEXT,
    "location_expires_at" TIMESTAMPTZ(6),
    "resolved_at" TIMESTAMPTZ(6),
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL,

    CONSTRAINT "care_alerts_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "care_alert_deliveries" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "alert_id" UUID NOT NULL,
    "caregiver_id" UUID NOT NULL,
    "rank" INTEGER NOT NULL,
    "notified_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "push_status" "notification_status" NOT NULL,
    "sms_status" "notification_status" NOT NULL,
    "seen_at" TIMESTAMPTZ(6),
    "responded_at" TIMESTAMPTZ(6),
    "response" "delivery_response",
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL,

    CONSTRAINT "care_alert_deliveries_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "care_nudges" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "patient_id" UUID NOT NULL,
    "caregiver_id" UUID NOT NULL,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL,

    CONSTRAINT "care_nudges_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "care_relationships_patient_id_status_idx" ON "care_relationships"("patient_id", "status");

-- CreateIndex
CREATE INDEX "care_relationships_caregiver_id_status_idx" ON "care_relationships"("caregiver_id", "status");

-- CreateIndex
CREATE UNIQUE INDEX "care_permission_grants_relationship_id_permission_key" ON "care_permission_grants"("relationship_id", "permission");

-- CreateIndex
CREATE UNIQUE INDEX "care_invite_tokens_token_hash_key" ON "care_invite_tokens"("token_hash");

-- CreateIndex
CREATE INDEX "care_invite_tokens_patient_id_idx" ON "care_invite_tokens"("patient_id");

-- CreateIndex
CREATE INDEX "data_access_log_patient_id_created_at_idx" ON "data_access_log"("patient_id", "created_at" DESC);

-- CreateIndex
CREATE UNIQUE INDEX "care_alerts_client_request_id_key" ON "care_alerts"("client_request_id");

-- CreateIndex
CREATE INDEX "care_alerts_patient_id_created_at_idx" ON "care_alerts"("patient_id", "created_at" DESC);

-- CreateIndex
CREATE INDEX "care_alerts_status_next_escalation_at_idx" ON "care_alerts"("status", "next_escalation_at");

-- CreateIndex
CREATE INDEX "care_alert_deliveries_caregiver_id_idx" ON "care_alert_deliveries"("caregiver_id");

-- CreateIndex
CREATE UNIQUE INDEX "care_alert_deliveries_alert_id_caregiver_id_key" ON "care_alert_deliveries"("alert_id", "caregiver_id");

-- CreateIndex
CREATE INDEX "care_nudges_patient_id_caregiver_id_created_at_idx" ON "care_nudges"("patient_id", "caregiver_id", "created_at" DESC);

-- AddForeignKey
ALTER TABLE "care_relationships" ADD CONSTRAINT "care_relationships_patient_id_fkey" FOREIGN KEY ("patient_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "care_relationships" ADD CONSTRAINT "care_relationships_caregiver_id_fkey" FOREIGN KEY ("caregiver_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "care_permission_grants" ADD CONSTRAINT "care_permission_grants_relationship_id_fkey" FOREIGN KEY ("relationship_id") REFERENCES "care_relationships"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "care_alerts" ADD CONSTRAINT "care_alerts_patient_id_fkey" FOREIGN KEY ("patient_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "care_alert_deliveries" ADD CONSTRAINT "care_alert_deliveries_alert_id_fkey" FOREIGN KEY ("alert_id") REFERENCES "care_alerts"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "care_alert_deliveries" ADD CONSTRAINT "care_alert_deliveries_caregiver_id_fkey" FOREIGN KEY ("caregiver_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;
