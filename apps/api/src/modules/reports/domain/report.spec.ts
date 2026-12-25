import { describe, expect, it } from 'vitest';
import { describeSchedule, formatValue, hundredths, tenths } from './format';
import { renderReportPdf } from './pdf';
import { buildReportDocument, REPORT_DISCLAIMER, type ReportInput } from './report-data';

describe('format', () => {
  it('convertit sans flottant', () => {
    expect(tenths(368)).toBe('36,8');
    expect(tenths(700)).toBe('70,0');
    expect(hundredths(105)).toBe('1,05');
    expect(hundredths(100)).toBe('1,00');
    expect(hundredths(7)).toBe('0,07');
  });
  it('écrit les valeurs avec leur unité', () => {
    expect(formatValue('GLUCOSE', 105, null, 'FASTING')).toBe('105 mg/dL (1,05 g/L), à jeun');
    expect(formatValue('BLOOD_PRESSURE', 120, 80, null)).toBe('120/80 mmHg');
    expect(formatValue('TEMPERATURE', 368, null, null)).toBe('36,8 °C');
    expect(formatValue('WEIGHT', 705, null, null)).toBe('70,5 kg');
  });
  it('décrit les horaires', () => {
    expect(
      describeSchedule({
        kind: 'WEEKDAYS',
        localTimes: ['08:00'],
        weekdays: [1, 3],
        intervalDays: null,
        intervalHours: null,
      }),
    ).toBe('lundi, mercredi à 08:00');
    expect(describeSchedule(null)).toBe('Horaire non renseigné');
  });
});

const input: ReportInput = {
  patientName: 'Awa Démo',
  from: '2026-12-01',
  to: '2026-12-31',
  generatedOn: '2026-12-31',
  timezone: 'Africa/Brazzaville',
  doctorName: 'Dr Exemple',
  allergies: 'Pénicilline',
  treatments: [
    {
      name: 'Médicament A',
      form: 'comprimé',
      dosageText: '500 mg',
      meal: 'AFTER',
      instructions: 'Avec un grand verre d’eau',
      status: 'ACTIVE',
      schedule: {
        kind: 'DAILY',
        localTimes: ['08:00', '20:00'],
        weekdays: [],
        intervalDays: null,
        intervalHours: null,
      },
    },
  ],
  adherence: { taken: 50, skipped: 2, unconfirmed: 8, total: 60, percent: 83 },
  measurements: [
    {
      kind: 'GLUCOSE',
      value1: 105,
      value2: null,
      context: 'FASTING',
      symptomText: null,
      measuredAt: '2026-12-10T07:00:00Z',
      outOfRange: null,
    },
    {
      kind: 'GLUCOSE',
      value1: 180,
      value2: null,
      context: 'AFTER_MEAL',
      symptomText: null,
      measuredAt: '2026-12-11T13:00:00Z',
      outOfRange: 'HIGH',
    },
    {
      kind: 'SYMPTOM',
      value1: null,
      value2: null,
      context: null,
      symptomText: 'Mal de tête',
      measuredAt: '2026-12-12T09:00:00Z',
      outOfRange: null,
    },
  ],
  thresholds: [
    {
      kind: 'GLUCOSE',
      scope: 'FASTING',
      min1: 70,
      max1: 130,
      min2: null,
      max2: null,
      note: 'Dr Exemple',
    },
  ],
};

describe('buildReportDocument', () => {
  const doc = buildReportDocument(input);
  const text = JSON.stringify(doc);

  it('contient traitements, prises, mesures, symptômes et seuils du médecin', () => {
    const titles = doc.sections.map((s) => s.title);
    expect(titles).toEqual([
      'Patient',
      'Traitements',
      'Prises sur la période',
      'Glycémie',
      'Symptômes notés',
      'Valeurs indiquées par le médecin',
    ]);
    expect(text).toContain('Prises non confirmées : 8');
    expect(text).toContain('Hors des valeurs indiquées par le médecin');
  });
  it('n’écrit jamais « oubli » ni un conseil : « non confirmée » seulement', () => {
    expect(text.replace(REPORT_DISCLAIMER, '')).not.toMatch(/oubli/i);
  });
  it('n’invente aucun seuil : il reprend ceux saisis', () => {
    expect(text).toContain('Glycémie à jeun : de 70 mg/dL à 130 mg/dL (Dr Exemple)');
  });
  it('sans donnée, le dit clairement', () => {
    const empty = buildReportDocument({
      ...input,
      treatments: [],
      measurements: [],
      thresholds: [],
      adherence: { taken: 0, skipped: 0, unconfirmed: 0, total: 0, percent: null },
    });
    expect(JSON.stringify(empty)).toContain('Aucune mesure saisie sur la période.');
    expect(JSON.stringify(empty)).toContain('Aucun traitement enregistré.');
  });
});

describe('renderReportPdf', () => {
  it('produit un vrai PDF', async () => {
    const pdf = await renderReportPdf(buildReportDocument(input));
    expect(pdf.subarray(0, 5).toString('latin1')).toBe('%PDF-');
    expect(pdf.subarray(-6).toString('latin1')).toContain('%%EOF');
    expect(pdf.length).toBeGreaterThan(1500);
  });
  it('tient sur plusieurs pages quand il y a beaucoup de mesures', async () => {
    const many = Array.from({ length: 120 }, (_, i) => ({
      kind: 'PULSE' as const,
      value1: 60 + (i % 30),
      value2: null,
      context: null,
      symptomText: null,
      measuredAt: new Date(Date.UTC(2026, 11, 1, i % 24)).toISOString(),
      outOfRange: null,
    }));
    const pdf = await renderReportPdf(buildReportDocument({ ...input, measurements: many }));
    expect((pdf.toString('latin1').match(/\/Type \/Page\b/g) ?? []).length).toBeGreaterThan(1);
  });
});
