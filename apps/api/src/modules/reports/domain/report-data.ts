import {
  formatDate,
  formatDateTime,
  formatValue,
  describeSchedule,
  KIND_LABEL,
  MEAL_LABEL,
  type ScheduleLike,
} from './format';
import type { Adherence } from '../../treatments/domain/adherence';
import type {
  Direction,
  MeasurementContextName,
  MeasurementKindName,
} from '../../measurements/domain/measures';

export interface ReportInput {
  patientName: string;
  from: string;
  to: string;
  generatedOn: string;
  timezone: string;
  doctorName: string | null;
  allergies: string | null;
  treatments: Array<{
    name: string;
    form: string;
    dosageText: string;
    meal: keyof typeof MEAL_LABEL;
    instructions: string | null;
    status: string;
    schedule: ScheduleLike | null;
  }>;
  adherence: Adherence;
  measurements: Array<{
    kind: MeasurementKindName;
    value1: number | null;
    value2: number | null;
    context: MeasurementContextName | null;
    symptomText: string | null;
    measuredAt: string;
    outOfRange: Direction | null;
  }>;
  thresholds: Array<{
    kind: MeasurementKindName;
    scope: 'ANY' | 'FASTING' | 'AFTER_MEAL';
    min1: number | null;
    max1: number | null;
    min2: number | null;
    max2: number | null;
    note: string | null;
  }>;
}

export interface ReportSection {
  title: string;
  /** Paragraphes de texte simple. */
  lines: string[];
  /** Tableau facultatif : première ligne = en-têtes. */
  table?: string[][];
}

export interface ReportDocument {
  title: string;
  subtitle: string;
  sections: ReportSection[];
  footer: string;
}

export const REPORT_DISCLAIMER =
  'Document établi par le patient à partir de ses propres saisies dans Salissa. Il ne remplace pas un avis médical : ' +
  'Salissa n’interprète pas ces données. « Prise non confirmée » signifie que la prise n’a pas été notée, pas qu’elle a été oubliée.';

const SCOPE_LABEL = { ANY: '', FASTING: ' à jeun', AFTER_MEAL: ' après repas' } as const;

function thresholdText(t: ReportInput['thresholds'][number]): string {
  const unit = (n: number) => formatValue(t.kind, n, t.kind === 'BLOOD_PRESSURE' ? 1 : null, null);
  const parts: string[] = [];
  if (t.kind === 'BLOOD_PRESSURE') {
    if (t.min1 !== null || t.max1 !== null) {
      parts.push(`systolique ${t.min1 ?? '…'} à ${t.max1 ?? '…'} mmHg`);
    }
    if (t.min2 !== null || t.max2 !== null) {
      parts.push(`diastolique ${t.min2 ?? '…'} à ${t.max2 ?? '…'} mmHg`);
    }
  } else {
    const low = t.min1 !== null ? unit(t.min1).replace(/ \(.*\)/, '') : '…';
    const high = t.max1 !== null ? unit(t.max1).replace(/ \(.*\)/, '') : '…';
    parts.push(`de ${low} à ${high}`);
  }
  return `${KIND_LABEL[t.kind]}${SCOPE_LABEL[t.scope]} : ${parts.join(' ; ')}${t.note ? ` (${t.note})` : ''}`;
}

/** Compose le contenu du rapport : mêmes données que l'application, rien de plus, rien d'interprété. */
export function buildReportDocument(input: ReportInput): ReportDocument {
  const sections: ReportSection[] = [];

  sections.push({
    title: 'Patient',
    lines: [
      input.patientName,
      `Période : du ${formatDate(input.from)} au ${formatDate(input.to)}`,
      ...(input.doctorName ? [`Médecin traitant : ${input.doctorName}`] : []),
      ...(input.allergies ? [`Allergies déclarées : ${input.allergies}`] : []),
    ],
  });

  sections.push({
    title: 'Traitements',
    lines: input.treatments.length === 0 ? ['Aucun traitement enregistré.'] : [],
    ...(input.treatments.length > 0
      ? {
          table: [
            ['Médicament', 'Dose', 'Horaire', 'Consigne du médecin'],
            ...input.treatments.map((t) => [
              `${t.name} (${t.form})${t.status === 'PAUSED' ? ' — en pause' : ''}`,
              t.dosageText,
              [describeSchedule(t.schedule), MEAL_LABEL[t.meal]].filter(Boolean).join(', '),
              t.instructions ?? '',
            ]),
          ],
        }
      : {}),
  });

  const a = input.adherence;
  sections.push({
    title: 'Prises sur la période',
    lines:
      a.total === 0
        ? ['Aucune prise clôturée sur la période.']
        : [
            `Prises confirmées : ${a.taken} sur ${a.total}${a.percent !== null ? ` (${a.percent} %)` : ''}`,
            `Prises sautées volontairement : ${a.skipped}`,
            `Prises non confirmées : ${a.unconfirmed}`,
          ],
  });

  const numeric = input.measurements.filter((m) => m.kind !== 'SYMPTOM');
  const kinds = [...new Set(numeric.map((m) => m.kind))];
  if (kinds.length === 0) {
    sections.push({ title: 'Mesures', lines: ['Aucune mesure saisie sur la période.'] });
  }
  for (const kind of kinds) {
    sections.push({
      title: KIND_LABEL[kind],
      lines: [],
      table: [
        ['Date', 'Valeur', 'Remarque'],
        ...numeric
          .filter((m) => m.kind === kind)
          .map((m) => [
            formatDateTime(m.measuredAt, input.timezone),
            formatValue(m.kind, m.value1, m.value2, m.context),
            m.outOfRange ? 'Hors des valeurs indiquées par le médecin' : '',
          ]),
      ],
    });
  }

  const symptoms = input.measurements.filter((m) => m.kind === 'SYMPTOM');
  if (symptoms.length > 0) {
    sections.push({
      title: 'Symptômes notés',
      lines: [],
      table: [
        ['Date', 'Symptôme'],
        ...symptoms.map((m) => [formatDateTime(m.measuredAt, input.timezone), m.symptomText ?? '']),
      ],
    });
  }

  if (input.thresholds.length > 0) {
    sections.push({
      title: 'Valeurs indiquées par le médecin',
      lines: [
        'Saisies par le patient telles que son médecin les a données.',
        ...input.thresholds.map(thresholdText),
      ],
    });
  }

  return {
    title: 'Rapport pour mon médecin',
    subtitle: `Généré le ${formatDate(input.generatedOn)} avec Salissa`,
    sections,
    footer: REPORT_DISCLAIMER,
  };
}
