import { describe, expect, it } from 'vitest';
import type { Intake, IntakeEvent } from './intakes-api';
import { overlayQueue, selectForHome } from './local-apply';

const base: Intake = {
  id: 'i1',
  treatmentId: 't1',
  treatmentName: 'Médicament A',
  dosageText: '500 mg',
  quantity: 1,
  meal: 'NONE',
  scheduledAt: '2027-01-04T08:00:00.000Z',
  asNeeded: false,
  status: 'PLANNED',
  takenAt: null,
  late: false,
  postponedUntil: null,
  declaredByCaregiver: false,
  undoableUntil: null,
};
const event = (over: Partial<IntakeEvent>): IntakeEvent => ({
  eventId: 'e1',
  intakeId: 'i1',
  type: 'TAKE',
  occurredAt: '2027-01-04T08:01:00.000Z',
  ...over,
});
const sameDay = () => '2027-01-04';

describe('overlayQueue', () => {
  it('marque la prise comme prise et ouvre la fenêtre d’annulation de 10 minutes', () => {
    const [taken] = overlayQueue([base], [{ event: event({}) }]);
    expect(taken?.status).toBe('TAKEN');
    expect(taken?.undoableUntil).toBe('2027-01-04T08:11:00.000Z');
  });

  it('ne modifie pas la liste d’origine', () => {
    overlayQueue([base], [{ event: event({}) }]);
    expect(base.status).toBe('PLANNED');
  });

  it('rejoue dans l’ordre : prise puis annulation', () => {
    const [intake] = overlayQueue(
      [base],
      [{ event: event({}) }, { event: event({ eventId: 'e2', type: 'UNDO' }) }],
    );
    expect(intake?.status).toBe('PLANNED');
    expect(intake?.takenAt).toBeNull();
  });

  it('reporte et saute', () => {
    const [postponed] = overlayQueue(
      [base],
      [{ event: event({ type: 'POSTPONE', postponeMinutes: 30 }) }],
    );
    expect(postponed?.status).toBe('POSTPONED');
    expect(postponed?.postponedUntil).toBe('2027-01-04T08:31:00.000Z');
    const [skipped] = overlayQueue([base], [{ event: event({ type: 'SKIP' }) }]);
    expect(skipped?.status).toBe('SKIPPED');
  });

  it('ajoute une prise « si besoin » avant la réponse du serveur', () => {
    const items = overlayQueue(
      [],
      [
        {
          event: event({ type: 'TAKE_AS_NEEDED', intakeId: 'n1', treatmentId: 't2' }),
          asNeededInfo: { treatmentName: 'Médicament B', dosageText: '1 g', quantity: 1 },
        },
      ],
    );
    expect(items).toHaveLength(1);
    expect(items[0]).toMatchObject({ asNeeded: true, status: 'TAKEN', treatmentId: 't2' });
  });
});

describe('selectForHome', () => {
  const at = (iso: string) => new Date(iso).getTime();
  const later: Intake = { ...base, id: 'i2', scheduledAt: '2027-01-04T20:00:00.000Z' };

  it('met en avant la prise dont l’heure est proche', () => {
    const sel = selectForHome([base, later], '2027-01-04', sameDay, at('2027-01-04T07:45:00Z'));
    expect(sel.current?.id).toBe('i1');
    expect(sel.next?.id).toBe('i2');
  });

  it('n’en met aucune en avant tant qu’il est trop tôt', () => {
    const sel = selectForHome([base, later], '2027-01-04', sameDay, at('2027-01-04T05:00:00Z'));
    expect(sel.current).toBeNull();
    expect(sel.next?.id).toBe('i1');
  });

  it('propose de confirmer une prise non confirmée pendant 24 h seulement', () => {
    const missed: Intake = { ...base, status: 'MISSED' };
    expect(
      selectForHome([missed], '2027-01-04', sameDay, at('2027-01-04T10:00:00Z')).unconfirmed,
    ).toHaveLength(1);
    expect(
      selectForHome([missed], '2027-01-05', sameDay, at('2027-01-05T09:00:00Z')).unconfirmed,
    ).toHaveLength(0);
  });

  it('un report repousse l’heure de la prise', () => {
    const postponed: Intake = {
      ...base,
      status: 'POSTPONED',
      postponedUntil: '2027-01-04T09:00:00.000Z',
    };
    const sel = selectForHome([postponed], '2027-01-04', sameDay, at('2027-01-04T07:00:00Z'));
    expect(sel.current).toBeNull();
    expect(sel.next?.id).toBe('i1');
  });
});
