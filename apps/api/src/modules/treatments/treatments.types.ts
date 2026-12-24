import type { ScheduleSpec } from './domain/schedule-generator';

export type MealName = 'NONE' | 'BEFORE' | 'DURING' | 'AFTER';
export type TreatmentStatusName = 'ACTIVE' | 'PAUSED' | 'ARCHIVED';

export interface TreatmentView {
  id: string;
  name: string;
  form: string;
  dosageText: string;
  quantityPerIntake: number;
  meal: MealName;
  startsOn: string;
  endsOn: string | null;
  status: TreatmentStatusName;
  instructions: string | null;
  stockQuantity: number | null;
  /** Estimation d'après le stock déclaré ; nulle si on ne peut pas l'estimer. */
  daysLeft: number | null;
  renewalSuggested: boolean;
  hasPhoto: boolean;
  schedule: {
    kind: ScheduleSpec['kind'];
    localTimes: string[];
    weekdays: number[];
    intervalDays: number | null;
    intervalHours: number | null;
  } | null;
}

/** Ce dont le planificateur a besoin pour générer les prises d'un traitement. */
export interface PlanningView {
  id: string;
  patientId: string;
  name: string;
  dosageText: string;
  quantityPerIntake: number;
  meal: MealName;
  startsOn: string;
  endsOn: string | null;
  status: TreatmentStatusName;
  stockQuantity: number | null;
  renewalNotifiedAt: Date | null;
  schedule: (ScheduleSpec & { id: string }) | null;
}

export const TREATMENT_CHANGED = 'treatment.changed';
export interface TreatmentChanged {
  treatmentId: string;
  patientId: string;
}
