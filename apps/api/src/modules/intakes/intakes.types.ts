import type { IntakeStatusName } from '../treatments/domain/intake-state';
import type { MealName } from '../treatments/treatments.types';

export interface IntakeView {
  id: string;
  treatmentId: string;
  treatmentName: string;
  dosageText: string;
  quantity: number;
  meal: MealName;
  scheduledAt: string | null;
  asNeeded: boolean;
  status: IntakeStatusName;
  takenAt: string | null;
  late: boolean;
  postponedUntil: string | null;
  /** Prise notée par un proche : distincte d'une confirmation du patient. */
  declaredByCaregiver: boolean;
  /** Jusqu'à quand la prise peut être annulée (erreur de clic). */
  undoableUntil: string | null;
}

export type EventOutcome = 'applied' | 'duplicate' | 'unchanged' | 'rejected';

export interface EventResult {
  eventId: string;
  intakeId: string;
  outcome: EventOutcome;
  code?: string;
  intake?: IntakeView;
}

export const INTAKE_MISSED = 'intake.missed';
/** Annoncé après toute confirmation de prise (patient ou proche). */
export const INTAKE_TAKEN = 'intake.taken';
export interface IntakeTaken {
  intakeId: string;
  patientId: string;
}
