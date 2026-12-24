import { describe, expect, it } from 'vitest';
import { buildInput, emptyDraft, stepsFor, validateStep } from './wizard-model';

const draft = () => ({
  ...emptyDraft('2027-01-04'),
  name: ' Médicament A ',
  form: 'comprimé',
  dosageText: '500 mg',
  quantity: '0,5',
});

describe('wizard-model', () => {
  it('exige un nom, une forme et un dosage', () => {
    const errors = validateStep('name', { ...draft(), name: '  ' });
    expect(errors['name']).toBe('careNameRequired');
    expect(validateStep('dose', { ...draft(), form: '', dosageText: '' })).toHaveProperty('form');
  });

  it('accepte la virgule décimale pour la quantité', () => {
    expect(validateStep('dose', draft())).toEqual({});
    expect(buildInput(draft()).quantityPerIntake).toBe(0.5);
    expect(validateStep('dose', { ...draft(), quantity: 'abc' })).toHaveProperty('quantity');
  });

  it('vérifie les jours et heures selon le rythme', () => {
    expect(validateStep('times', { ...draft(), kind: 'WEEKDAYS' })).toHaveProperty('weekdays');
    expect(validateStep('times', { ...draft(), times: ['25:00'] })).toHaveProperty('times');
    expect(
      validateStep('times', { ...draft(), kind: 'EVERY_X_DAYS', intervalDays: '1' }),
    ).toHaveProperty('intervalDays');
    expect(validateStep('times', { ...draft(), kind: 'AS_NEEDED', times: [] })).toEqual({});
  });

  it('refuse une fin avant le début', () => {
    expect(validateStep('dates', { ...draft(), endsOn: '2027-01-01' })).toHaveProperty('endsOn');
    expect(validateStep('dates', { ...draft(), endsOn: '2027-02-01' })).toEqual({});
  });

  it('construit un horaire cohérent avec les règles du serveur', () => {
    const daily = buildInput({ ...draft(), times: ['20:00', '08:00', '08:00'] });
    expect(daily.name).toBe('Médicament A');
    expect(daily.schedule).toEqual({ kind: 'DAILY', localTimes: ['08:00', '20:00'] });
    const hours = buildInput({ ...draft(), kind: 'EVERY_X_HOURS', times: ['06:00', '09:00'] });
    expect(hours.schedule).toEqual({
      kind: 'EVERY_X_HOURS',
      localTimes: ['06:00'],
      intervalHours: 8,
    });
    const needed = buildInput({ ...draft(), kind: 'AS_NEEDED' });
    expect(needed.schedule).toEqual({ kind: 'AS_NEEDED', localTimes: [] });
  });

  it('saute l’étape des heures pour « si besoin »', () => {
    expect(stepsFor('AS_NEEDED')).not.toContain('times');
    expect(stepsFor('DAILY')).toContain('times');
  });
});
