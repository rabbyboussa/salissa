-- CreateEnum
CREATE TYPE "measurement_kind" AS ENUM ('GLUCOSE', 'BLOOD_PRESSURE', 'WEIGHT', 'PULSE', 'TEMPERATURE', 'SYMPTOM');

-- CreateEnum
CREATE TYPE "measurement_context" AS ENUM ('FASTING', 'AFTER_MEAL');

-- CreateEnum
CREATE TYPE "threshold_scope" AS ENUM ('ANY', 'FASTING', 'AFTER_MEAL');

-- CreateEnum
CREATE TYPE "appointment_kind" AS ENUM ('CONSULTATION', 'ANALYSIS', 'CHECKUP', 'OTHER');

-- CreateEnum
CREATE TYPE "appointment_status" AS ENUM ('PLANNED', 'DONE', 'CANCELLED');

-- CreateEnum
CREATE TYPE "companion_status" AS ENUM ('PROPOSED', 'ACCEPTED', 'DECLINED');

-- CreateEnum
CREATE TYPE "advice_category" AS ENUM ('FOOD', 'ACTIVITY', 'CARE', 'WARNING_SIGNS');

-- CreateEnum
CREATE TYPE "advice_status" AS ENUM ('DRAFT', 'IN_REVIEW', 'VALIDATED', 'PUBLISHED', 'ARCHIVED');

-- CreateEnum
CREATE TYPE "report_status" AS ENUM ('PENDING', 'READY', 'FAILED', 'EXPIRED');

-- AlterTable
ALTER TABLE "patient_profiles" ADD COLUMN     "simple_mode" BOOLEAN NOT NULL DEFAULT false;

-- CreateTable
CREATE TABLE "measurements" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "patient_id" UUID NOT NULL,
    "kind" "measurement_kind" NOT NULL,
    "value1" INTEGER,
    "value2" INTEGER,
    "context" "measurement_context",
    "symptom_text" TEXT,
    "measured_at" TIMESTAMPTZ(6) NOT NULL,
    "client_event_id" UUID NOT NULL,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL,

    CONSTRAINT "measurements_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "measurement_thresholds" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "patient_id" UUID NOT NULL,
    "kind" "measurement_kind" NOT NULL,
    "scope" "threshold_scope" NOT NULL DEFAULT 'ANY',
    "min_1" INTEGER,
    "max_1" INTEGER,
    "min_2" INTEGER,
    "max_2" INTEGER,
    "note" TEXT,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL,

    CONSTRAINT "measurement_thresholds_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "health_profiles" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "patient_id" UUID NOT NULL,
    "doctor_name" TEXT,
    "doctor_phone_encrypted" TEXT,
    "allergies" TEXT,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL,

    CONSTRAINT "health_profiles_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "emergency_contacts" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "patient_id" UUID NOT NULL,
    "name" TEXT NOT NULL,
    "relation" TEXT,
    "phone_encrypted" TEXT NOT NULL,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL,

    CONSTRAINT "emergency_contacts_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "emergency_cards" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "patient_id" UUID NOT NULL,
    "token_hash" TEXT,
    "show_allergies" BOOLEAN NOT NULL DEFAULT true,
    "show_treatments" BOOLEAN NOT NULL DEFAULT true,
    "show_contacts" BOOLEAN NOT NULL DEFAULT true,
    "expires_at" TIMESTAMPTZ(6),
    "activated_at" TIMESTAMPTZ(6),
    "revoked_at" TIMESTAMPTZ(6),
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL,

    CONSTRAINT "emergency_cards_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "emergency_card_views" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "patient_id" UUID NOT NULL,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL,

    CONSTRAINT "emergency_card_views_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "appointments" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "patient_id" UUID NOT NULL,
    "kind" "appointment_kind" NOT NULL,
    "starts_at" TIMESTAMPTZ(6) NOT NULL,
    "practitioner" TEXT,
    "location" TEXT,
    "documents_to_bring" TEXT,
    "questions_to_ask" TEXT,
    "notes" TEXT,
    "status" "appointment_status" NOT NULL DEFAULT 'PLANNED',
    "reminder_offsets_min" INTEGER[] DEFAULT ARRAY[10080, 1440, 120]::INTEGER[],
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL,

    CONSTRAINT "appointments_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "appointment_companions" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "appointment_id" UUID NOT NULL,
    "caregiver_id" UUID NOT NULL,
    "status" "companion_status" NOT NULL DEFAULT 'PROPOSED',
    "responded_at" TIMESTAMPTZ(6),
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL,

    CONSTRAINT "appointment_companions_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "appointment_reminders" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "appointment_id" UUID NOT NULL,
    "offset_min" INTEGER NOT NULL,
    "sent_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL,

    CONSTRAINT "appointment_reminders_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "advice_articles" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "slug" TEXT NOT NULL,
    "title" TEXT NOT NULL,
    "condition_label" TEXT NOT NULL,
    "category" "advice_category" NOT NULL,
    "summary" TEXT NOT NULL,
    "paragraphs" TEXT[],
    "status" "advice_status" NOT NULL DEFAULT 'DRAFT',
    "is_sample" BOOLEAN NOT NULL DEFAULT false,
    "reviewer_name" TEXT,
    "reviewer_title" TEXT,
    "source" TEXT,
    "source_url" TEXT,
    "reviewed_on" DATE,
    "published_at" TIMESTAMPTZ(6),
    "created_by" UUID,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL,

    CONSTRAINT "advice_articles_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "reports" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "patient_id" UUID NOT NULL,
    "from_date" DATE NOT NULL,
    "to_date" DATE NOT NULL,
    "status" "report_status" NOT NULL DEFAULT 'PENDING',
    "storage_key" TEXT,
    "size_bytes" INTEGER,
    "failure_code" TEXT,
    "expires_at" TIMESTAMPTZ(6) NOT NULL,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL,

    CONSTRAINT "reports_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "measurements_client_event_id_key" ON "measurements"("client_event_id");

-- CreateIndex
CREATE INDEX "measurements_patient_id_kind_measured_at_idx" ON "measurements"("patient_id", "kind", "measured_at" DESC);

-- CreateIndex
CREATE UNIQUE INDEX "measurement_thresholds_patient_id_kind_scope_key" ON "measurement_thresholds"("patient_id", "kind", "scope");

-- CreateIndex
CREATE UNIQUE INDEX "health_profiles_patient_id_key" ON "health_profiles"("patient_id");

-- CreateIndex
CREATE INDEX "emergency_contacts_patient_id_created_at_idx" ON "emergency_contacts"("patient_id", "created_at");

-- CreateIndex
CREATE UNIQUE INDEX "emergency_cards_patient_id_key" ON "emergency_cards"("patient_id");

-- CreateIndex
CREATE UNIQUE INDEX "emergency_cards_token_hash_key" ON "emergency_cards"("token_hash");

-- CreateIndex
CREATE INDEX "emergency_card_views_patient_id_created_at_idx" ON "emergency_card_views"("patient_id", "created_at" DESC);

-- CreateIndex
CREATE INDEX "appointments_patient_id_starts_at_idx" ON "appointments"("patient_id", "starts_at");

-- CreateIndex
CREATE INDEX "appointments_status_starts_at_idx" ON "appointments"("status", "starts_at");

-- CreateIndex
CREATE INDEX "appointment_companions_caregiver_id_status_idx" ON "appointment_companions"("caregiver_id", "status");

-- CreateIndex
CREATE UNIQUE INDEX "appointment_companions_appointment_id_caregiver_id_key" ON "appointment_companions"("appointment_id", "caregiver_id");

-- CreateIndex
CREATE UNIQUE INDEX "appointment_reminders_appointment_id_offset_min_key" ON "appointment_reminders"("appointment_id", "offset_min");

-- CreateIndex
CREATE UNIQUE INDEX "advice_articles_slug_key" ON "advice_articles"("slug");

-- CreateIndex
CREATE INDEX "advice_articles_status_condition_label_idx" ON "advice_articles"("status", "condition_label");

-- CreateIndex
CREATE INDEX "reports_patient_id_created_at_idx" ON "reports"("patient_id", "created_at" DESC);

-- CreateIndex
CREATE INDEX "reports_status_expires_at_idx" ON "reports"("status", "expires_at");

-- AddForeignKey
ALTER TABLE "measurements" ADD CONSTRAINT "measurements_patient_id_fkey" FOREIGN KEY ("patient_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "measurement_thresholds" ADD CONSTRAINT "measurement_thresholds_patient_id_fkey" FOREIGN KEY ("patient_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "health_profiles" ADD CONSTRAINT "health_profiles_patient_id_fkey" FOREIGN KEY ("patient_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "emergency_contacts" ADD CONSTRAINT "emergency_contacts_patient_id_fkey" FOREIGN KEY ("patient_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "emergency_cards" ADD CONSTRAINT "emergency_cards_patient_id_fkey" FOREIGN KEY ("patient_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "appointments" ADD CONSTRAINT "appointments_patient_id_fkey" FOREIGN KEY ("patient_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "appointment_companions" ADD CONSTRAINT "appointment_companions_appointment_id_fkey" FOREIGN KEY ("appointment_id") REFERENCES "appointments"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "appointment_reminders" ADD CONSTRAINT "appointment_reminders_appointment_id_fkey" FOREIGN KEY ("appointment_id") REFERENCES "appointments"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "reports" ADD CONSTRAINT "reports_patient_id_fkey" FOREIGN KEY ("patient_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;
