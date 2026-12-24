import { z } from 'zod';
import type { Meal } from '@/features/intakes/intakes-api';
import type { ScheduleKind, Treatment, TreatmentInput } from './treatments-api';

/** Ce que la personne a saisi, tel quel (texte) : la saisie n'est jamais effacée, même invalide. */
export interface WizardDraft {
  name: string;
  form: string;
  dosageText: string;
  quantity: string;
  kind: ScheduleKind;
  times: string[];
  weekdays: number[];
  intervalDays: string;
  intervalHours: string;
  meal: Meal;
  startsOn: string;
  endsOn: string;
  stock: string;
  instructions: string;
}

export function emptyDraft(today: string): WizardDraft {
  return {
    name: '',
    form: '',
    dosageText: '',
    quantity: '1',
    kind: 'DAILY',
    times: ['08:00'],
    weekdays: [],
    intervalDays: '2',
    intervalHours: '8',
    meal: 'NONE',
    startsOn: today,
    endsOn: '',
    stock: '',
    instructions: '',
  };
}

export function draftFromTreatment(treatment: Treatment): WizardDraft {
  const schedule = treatment.schedule;
  return {
    name: treatment.name,
    form: treatment.form,
    dosageText: treatment.dosageText,
    quantity: String(treatment.quantityPerIntake).replace('.', ','),
    kind: schedule?.kind ?? 'DAILY',
    times: schedule?.localTimes.length ? [...schedule.localTimes] : ['08:00'],
    weekdays: schedule?.weekdays ?? [],
    intervalDays: String(schedule?.intervalDays ?? 2),
    intervalHours: String(schedule?.intervalHours ?? 8),
    meal: treatment.meal,
    startsOn: treatment.startsOn,
    endsOn: treatment.endsOn ?? '',
    stock: treatment.stockQuantity === null ? '' : String(treatment.stockQuantity),
    instructions: treatment.instructions ?? '',
  };
}

const number = (text: string): number => Number(text.trim().replace(',', '.'));
const TIME = /^([01]\d|2[0-3]):[0-5]\d$/;
const DATE = /^\d{4}-(0[1-9]|1[0-2])-(0[1-9]|[12]\d|3[01])$/;

export type StepId =
  'name' | 'dose' | 'kind' | 'times' | 'meal' | 'dates' | 'stock' | 'instructions' | 'summary';

export const STEPS: StepId[] = [
  'name',
  'dose',
  'kind',
  'times',
  'meal',
  'dates',
  'stock',
  'instructions',
  'summary',
];

/** Une clé de message d'erreur (sous `validation`) par champ fautif ; vide si l'étape est valide. */
export function validateStep(step: StepId, draft: WizardDraft): Record<string, string> {
  const errors: Record<string, string> = {};
  const check = (field: string, schema: z.ZodType, value: unknown, key: string) => {
    if (!schema.safeParse(value).success) errors[field] = key;
  };
  switch (step) {
    case 'name':
      check('name', z.string().trim().min(1).max(120), draft.name, 'careNameRequired');
      break;
    case 'dose': {
      check('form', z.string().trim().min(1).max(40), draft.form, 'careFormRequired');
      check('dosageText', z.string().trim().min(1).max(60), draft.dosageText, 'careDosageRequired');
      const quantity = number(draft.quantity);
      check('quantity', z.number().min(0.01).max(999), quantity, 'careQuantityInvalid');
      break;
    }
    case 'times':
      if (draft.kind === 'AS_NEEDED') break;
      if (draft.kind === 'EVERY_X_DAYS')
        check(
          'intervalDays',
          z.number().int().min(2).max(365),
          number(draft.intervalDays),
          'careIntervalDays',
        );
      if (draft.kind === 'EVERY_X_HOURS')
        check(
          'intervalHours',
          z.number().int().min(1).max(48),
          number(draft.intervalHours),
          'careIntervalHours',
        );
      if (draft.kind === 'WEEKDAYS' && draft.weekdays.length === 0)
        errors['weekdays'] = 'careWeekdays';
      {
        const wanted = draft.kind === 'EVERY_X_HOURS' ? 1 : 1;
        if (draft.times.length < wanted || draft.times.some((time) => !TIME.test(time)))
          errors['times'] = 'careTimes';
      }
      break;
    case 'dates':
      check('startsOn', z.string().regex(DATE), draft.startsOn, 'careDateInvalid');
      if (draft.endsOn !== '') {
        check('endsOn', z.string().regex(DATE), draft.endsOn, 'careDateInvalid');
        if (!errors['endsOn'] && !errors['startsOn'] && draft.endsOn < draft.startsOn)
          errors['endsOn'] = 'careEndBeforeStart';
      }
      break;
    case 'stock':
      if (draft.stock.trim() !== '')
        check('stock', z.number().min(0).max(99999), number(draft.stock), 'careStockInvalid');
      break;
    case 'instructions':
      check('instructions', z.string().max(500), draft.instructions, 'careInstructionsLong');
      break;
    default:
      break;
  }
  return errors;
}

export function stepsFor(kind: ScheduleKind): StepId[] {
  return kind === 'AS_NEEDED' ? STEPS.filter((step) => step !== 'times') : STEPS;
}

/** Charge utile envoyée au serveur. Les valeurs sont celles saisies : rien n'est calculé ni corrigé. */
export function buildInput(draft: WizardDraft): TreatmentInput {
  const sorted = [...new Set(draft.times)].sort();
  const schedule: TreatmentInput['schedule'] = { kind: draft.kind, localTimes: [] };
  if (draft.kind !== 'AS_NEEDED') {
    schedule.localTimes = draft.kind === 'EVERY_X_HOURS' ? sorted.slice(0, 1) : sorted;
  }
  if (draft.kind === 'WEEKDAYS') schedule.weekdays = [...draft.weekdays].sort((a, b) => a - b);
  if (draft.kind === 'EVERY_X_DAYS') schedule.intervalDays = number(draft.intervalDays);
  if (draft.kind === 'EVERY_X_HOURS') schedule.intervalHours = number(draft.intervalHours);
  const input: TreatmentInput = {
    name: draft.name.trim(),
    form: draft.form.trim(),
    dosageText: draft.dosageText.trim(),
    quantityPerIntake: number(draft.quantity),
    meal: draft.meal,
    startsOn: draft.startsOn,
    schedule,
  };
  if (draft.endsOn !== '') input.endsOn = draft.endsOn;
  if (draft.instructions.trim() !== '') input.instructions = draft.instructions.trim();
  if (draft.stock.trim() !== '') input.stockQuantity = number(draft.stock);
  return input;
}
