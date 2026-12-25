import { describe, expect, it } from 'vitest';
import { outOfRange, scopeOf, summarize, validateMeasurement } from './measures';

describe('validateMeasurement', () => {
  it('accepte une glycémie avec son contexte', () => {
    expect(validateMeasurement({ kind: 'GLUCOSE', value1: 105, context: 'FASTING' })).toBeNull();
  });
  it('exige le contexte de la glycémie', () => {
    expect(validateMeasurement({ kind: 'GLUCOSE', value1: 105 })).toBe('glucose_context_required');
  });
  it('refuse une valeur hors des garde-fous de saisie (virgule oubliée)', () => {
    expect(validateMeasurement({ kind: 'GLUCOSE', value1: 5, context: 'FASTING' })).toBe(
      'measurement_value_out_of_bounds',
    );
    expect(validateMeasurement({ kind: 'TEMPERATURE', value1: 37 })).toBe(
      'measurement_value_out_of_bounds',
    );
  });
  it('exige les deux valeurs de la tension, la systolique plus haute', () => {
    expect(validateMeasurement({ kind: 'BLOOD_PRESSURE', value1: 120 })).toBe(
      'measurement_value_out_of_bounds',
    );
    expect(validateMeasurement({ kind: 'BLOOD_PRESSURE', value1: 80, value2: 120 })).toBe(
      'blood_pressure_order_invalid',
    );
    expect(validateMeasurement({ kind: 'BLOOD_PRESSURE', value1: 120, value2: 80 })).toBeNull();
  });
  it('refuse une seconde valeur ou un contexte là où ils n’ont pas de sens', () => {
    expect(validateMeasurement({ kind: 'WEIGHT', value1: 700, value2: 3 })).toBe(
      'measurement_invalid',
    );
    expect(validateMeasurement({ kind: 'PULSE', value1: 70, context: 'FASTING' })).toBe(
      'measurement_invalid',
    );
  });
  it('un symptôme n’est qu’un texte court', () => {
    expect(validateMeasurement({ kind: 'SYMPTOM', symptomText: 'Mal de tête' })).toBeNull();
    expect(validateMeasurement({ kind: 'SYMPTOM', symptomText: '   ' })).toBe(
      'symptom_text_invalid',
    );
    expect(validateMeasurement({ kind: 'SYMPTOM', symptomText: 'a'.repeat(201) })).toBe(
      'symptom_text_invalid',
    );
    expect(validateMeasurement({ kind: 'SYMPTOM', symptomText: 'x', value1: 3 })).toBe(
      'measurement_invalid',
    );
  });
});

describe('scopeOf', () => {
  it('ne distingue le contexte que pour la glycémie', () => {
    expect(scopeOf('GLUCOSE', 'AFTER_MEAL')).toBe('AFTER_MEAL');
    expect(scopeOf('WEIGHT', null)).toBe('ANY');
  });
});

describe('outOfRange', () => {
  const t = { min1: 70, max1: 130, min2: null, max2: null };
  it('compare seulement aux bornes saisies', () => {
    expect(outOfRange(100, null, t)).toBeNull();
    expect(outOfRange(69, null, t)).toBe('LOW');
    expect(outOfRange(131, null, t)).toBe('HIGH');
    expect(outOfRange(70, null, t)).toBeNull();
    expect(outOfRange(130, null, t)).toBeNull();
  });
  it('ne dit rien sans seuil saisi', () => {
    expect(outOfRange(999, null, null)).toBeNull();
    expect(outOfRange(999, null, undefined)).toBeNull();
  });
  it('la tension est hors bornes dès qu’une des deux valeurs l’est', () => {
    const bp = { min1: null, max1: 140, min2: null, max2: 90 };
    expect(outOfRange(130, 85, bp)).toBeNull();
    expect(outOfRange(130, 95, bp)).toBe('HIGH');
    expect(outOfRange(150, 85, bp)).toBe('HIGH');
  });
});

describe('summarize', () => {
  it('résume sans courbe : dernière valeur, minimum, maximum', () => {
    const s = summarize([
      { value1: 100, value2: null, measuredAt: new Date('2026-12-01T08:00:00Z') },
      { value1: 140, value2: null, measuredAt: new Date('2026-12-03T08:00:00Z') },
      { value1: 90, value2: null, measuredAt: new Date('2026-12-02T08:00:00Z') },
    ]);
    expect(s).toMatchObject({ count: 3, min1: 90, max1: 140 });
    expect(s.latest?.value1).toBe(140);
  });
  it('une série vide ne renvoie rien d’inventé', () => {
    expect(summarize([])).toEqual({ count: 0, latest: null, min1: null, max1: null });
  });
});
