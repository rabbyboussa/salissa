import { describe, expect, it } from 'vitest';
import { formatMeasure, formatSingle } from './measure-format';

const m = (
  kind: Parameters<typeof formatMeasure>[0]['kind'],
  value1: number | null,
  value2: number | null = null,
) => ({
  kind,
  value1,
  value2,
  symptomText: null,
});

describe('formatMeasure', () => {
  it('écrit chaque mesure avec son unité', () => {
    expect(formatMeasure(m('GLUCOSE', 105), 'MG_DL')).toBe('105 mg/dL');
    expect(formatMeasure(m('GLUCOSE', 105), 'G_L')).toBe('1,05 g/L');
    expect(formatMeasure(m('BLOOD_PRESSURE', 120, 80), 'MG_DL')).toBe('120/80 mmHg');
    expect(formatMeasure(m('WEIGHT', 705), 'MG_DL')).toBe('70,5 kg');
    expect(formatMeasure(m('TEMPERATURE', 368), 'MG_DL')).toBe('36,8 °C');
    expect(formatMeasure(m('PULSE', 72), 'MG_DL')).toBe('72 /min');
  });
  it('rend le texte d’un symptôme tel quel', () => {
    expect(
      formatMeasure(
        { kind: 'SYMPTOM', value1: null, value2: null, symptomText: 'Mal de tête' },
        'MG_DL',
      ),
    ).toBe('Mal de tête');
  });
  it('formatSingle n’affiche qu’une valeur de tension', () => {
    expect(formatSingle('BLOOD_PRESSURE', 140, 'MG_DL')).toBe('140 mmHg');
  });
});
