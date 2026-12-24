-- CreateEnum
CREATE TYPE "treatment_status" AS ENUM ('ACTIVE', 'PAUSED', 'ARCHIVED');

-- CreateEnum
CREATE TYPE "meal_instruction" AS ENUM ('NONE', 'BEFORE', 'DURING', 'AFTER');

-- CreateEnum
CREATE TYPE "schedule_kind" AS ENUM ('DAILY', 'WEEKDAYS', 'EVERY_X_DAYS', 'EVERY_X_HOURS', 'AS_NEEDED');

-- CreateEnum
CREATE TYPE "intake_status" AS ENUM ('PLANNED', 'TAKEN', 'POSTPONED', 'SKIPPED', 'MISSED');

-- CreateEnum
CREATE TYPE "intake_event_type" AS ENUM ('TAKEN', 'SKIPPED', 'POSTPONED', 'UNDONE', 'MISSED');

-- CreateEnum
CREATE TYPE "intake_actor" AS ENUM ('PATIENT', 'CAREGIVER', 'SYSTEM');

-- CreateEnum
CREATE TYPE "notification_kind" AS ENUM ('INTAKE_REMINDER', 'INTAKE_REMINDER_2', 'INTAKE_SMS', 'RENEWAL');

-- CreateEnum
CREATE TYPE "notification_channel" AS ENUM ('PUSH', 'SMS');

-- CreateEnum
CREATE TYPE "notification_status" AS ENUM ('SENT', 'FAILED', 'SKIPPED');

-- AlterTable
ALTER TABLE "patient_profiles" ADD COLUMN     "missed_after_min" INTEGER NOT NULL DEFAULT 60,
ADD COLUMN     "second_reminder_after_min" INTEGER NOT NULL DEFAULT 15,
ADD COLUMN     "show_name_in_notifications" BOOLEAN NOT NULL DEFAULT false,
ADD COLUMN     "sms_after_min" INTEGER NOT NULL DEFAULT 30;

-- CreateTable
CREATE TABLE "treatments" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "patient_id" UUID NOT NULL,
    "name" TEXT NOT NULL,
    "form" TEXT NOT NULL,
    "dosage_text" TEXT NOT NULL,
    "quantity_per_intake" DECIMAL(6,2) NOT NULL,
    "meal" "meal_instruction" NOT NULL DEFAULT 'NONE',
    "starts_on" DATE NOT NULL,
    "ends_on" DATE,
    "status" "treatment_status" NOT NULL DEFAULT 'ACTIVE',
    "instructions" TEXT,
    "stock_quantity" DECIMAL(8,2),
    "renewal_notified_at" TIMESTAMPTZ(6),
    "photo_key" TEXT,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL,

    CONSTRAINT "treatments_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "treatment_schedules" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "treatment_id" UUID NOT NULL,
    "kind" "schedule_kind" NOT NULL,
    "local_times" TEXT[],
    "weekdays" INTEGER[],
    "interval_days" INTEGER,
    "interval_hours" INTEGER,
    "valid_from" TIMESTAMPTZ(6) NOT NULL,
    "valid_to" TIMESTAMPTZ(6),
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL,

    CONSTRAINT "treatment_schedules_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "intakes" (
    "id" UUID NOT NULL,
    "patient_id" UUID NOT NULL,
    "treatment_id" UUID NOT NULL,
    "schedule_id" UUID,
    "scheduled_at" TIMESTAMPTZ(6),
    "as_needed" BOOLEAN NOT NULL DEFAULT false,
    "treatment_name" TEXT NOT NULL,
    "dosage_text" TEXT NOT NULL,
    "quantity" DECIMAL(6,2) NOT NULL,
    "meal" "meal_instruction" NOT NULL,
    "status" "intake_status" NOT NULL DEFAULT 'PLANNED',
    "taken_at" TIMESTAMPTZ(6),
    "late" BOOLEAN NOT NULL DEFAULT false,
    "skip_reason" TEXT,
    "postponed_until" TIMESTAMPTZ(6),
    "reminder_stage" INTEGER NOT NULL DEFAULT 0,
    "actor" "intake_actor" NOT NULL DEFAULT 'PATIENT',
    "status_changed_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL,

    CONSTRAINT "intakes_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "intake_events" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "intake_id" UUID NOT NULL,
    "client_event_id" UUID,
    "type" "intake_event_type" NOT NULL,
    "actor" "intake_actor" NOT NULL DEFAULT 'PATIENT',
    "occurred_at" TIMESTAMPTZ(6) NOT NULL,
    "received_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "reason" TEXT,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL,

    CONSTRAINT "intake_events_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "push_subscriptions" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "user_id" UUID NOT NULL,
    "endpoint" TEXT NOT NULL,
    "p256dh" TEXT NOT NULL,
    "auth" TEXT NOT NULL,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL,

    CONSTRAINT "push_subscriptions_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "notifications" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "user_id" UUID NOT NULL,
    "intake_id" UUID,
    "treatment_id" UUID,
    "kind" "notification_kind" NOT NULL,
    "channel" "notification_channel" NOT NULL,
    "status" "notification_status" NOT NULL,
    "sent_at" TIMESTAMPTZ(6),
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL,

    CONSTRAINT "notifications_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "outbox_events" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "type" TEXT NOT NULL,
    "aggregate_id" UUID NOT NULL,
    "payload" JSONB NOT NULL,
    "processed_at" TIMESTAMPTZ(6),
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL,

    CONSTRAINT "outbox_events_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "treatments_patient_id_status_idx" ON "treatments"("patient_id", "status");

-- CreateIndex
CREATE INDEX "treatment_schedules_treatment_id_idx" ON "treatment_schedules"("treatment_id");

-- CreateIndex
CREATE INDEX "intakes_patient_id_scheduled_at_idx" ON "intakes"("patient_id", "scheduled_at");

-- CreateIndex
CREATE INDEX "intakes_treatment_id_idx" ON "intakes"("treatment_id");

-- CreateIndex
CREATE UNIQUE INDEX "intakes_schedule_id_scheduled_at_key" ON "intakes"("schedule_id", "scheduled_at");

-- CreateIndex
CREATE UNIQUE INDEX "intake_events_client_event_id_key" ON "intake_events"("client_event_id");

-- CreateIndex
CREATE INDEX "intake_events_intake_id_received_at_idx" ON "intake_events"("intake_id", "received_at");

-- CreateIndex
CREATE UNIQUE INDEX "push_subscriptions_endpoint_key" ON "push_subscriptions"("endpoint");

-- CreateIndex
CREATE INDEX "push_subscriptions_user_id_idx" ON "push_subscriptions"("user_id");

-- CreateIndex
CREATE INDEX "notifications_user_id_created_at_idx" ON "notifications"("user_id", "created_at" DESC);

-- CreateIndex
CREATE INDEX "outbox_events_processed_at_created_at_idx" ON "outbox_events"("processed_at", "created_at");

-- AddForeignKey
ALTER TABLE "treatments" ADD CONSTRAINT "treatments_patient_id_fkey" FOREIGN KEY ("patient_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "treatment_schedules" ADD CONSTRAINT "treatment_schedules_treatment_id_fkey" FOREIGN KEY ("treatment_id") REFERENCES "treatments"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "intakes" ADD CONSTRAINT "intakes_patient_id_fkey" FOREIGN KEY ("patient_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "intakes" ADD CONSTRAINT "intakes_treatment_id_fkey" FOREIGN KEY ("treatment_id") REFERENCES "treatments"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "intakes" ADD CONSTRAINT "intakes_schedule_id_fkey" FOREIGN KEY ("schedule_id") REFERENCES "treatment_schedules"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "intake_events" ADD CONSTRAINT "intake_events_intake_id_fkey" FOREIGN KEY ("intake_id") REFERENCES "intakes"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "push_subscriptions" ADD CONSTRAINT "push_subscriptions_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "notifications" ADD CONSTRAINT "notifications_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;
