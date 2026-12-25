import { describe, expect, it } from 'vitest';
import { buildIcs, escapeIcsText, foldLine } from './ics';
import { dueOffsets } from './reminders';

const at = (iso: string) => new Date(iso);
const J7 = 10_080;
const J1 = 1_440;
const H2 = 120;

describe('dueOffsets', () => {
  const starts = at('2026-12-31T10:00:00Z');
  const sent = new Set<number>();

  it('envoie le rappel dont l’heure vient de passer', () => {
    expect(dueOffsets(starts, [J7, J1, H2], sent, at('2026-12-30T10:05:00Z'))).toEqual([J1]);
    expect(dueOffsets(starts, [J7, J1, H2], sent, at('2026-12-31T08:00:00Z'))).toEqual([H2]);
  });
  it('n’envoie rien avant l’heure du rappel', () => {
    expect(dueOffsets(starts, [J1], sent, at('2026-12-30T09:59:00Z'))).toEqual([]);
  });
  it('n’envoie pas un rappel déjà parti', () => {
    expect(dueOffsets(starts, [J1], new Set([J1]), at('2026-12-30T10:05:00Z'))).toEqual([]);
  });
  it('ignore un rappel trop en retard (rendez-vous créé la veille : pas de « J-7 » tardif)', () => {
    expect(dueOffsets(starts, [J7, J1, H2], sent, at('2026-12-30T11:00:00Z'))).toEqual([]);
  });
  it('n’envoie rien une fois le rendez-vous commencé', () => {
    expect(dueOffsets(starts, [H2], sent, at('2026-12-31T10:00:00Z'))).toEqual([]);
  });
  it('ne double pas une échéance répétée', () => {
    expect(dueOffsets(starts, [J1, J1], sent, at('2026-12-30T10:00:00Z'))).toEqual([J1]);
  });
});

describe('ics', () => {
  it('échappe les caractères spéciaux', () => {
    expect(escapeIcsText('a;b,c\\d\ne')).toBe('a\\;b\\,c\\\\d\\ne');
  });
  it('replie les lignes longues sans couper un caractère', () => {
    const folded = foldLine(`DESCRIPTION:${'é'.repeat(80)}`);
    for (const line of folded.split('\r\n'))
      expect(Buffer.byteLength(line, 'utf8')).toBeLessThanOrEqual(75);
    expect(folded.replace(/\r\n /g, '')).toBe(`DESCRIPTION:${'é'.repeat(80)}`);
  });
  it('fabrique un calendrier valide, titre neutre, heures en UTC', () => {
    const ics = buildIcs(
      [
        {
          id: 'abc',
          startsAt: at('2026-12-31T10:00:00Z'),
          practitioner: 'Dr Moukala',
          location: 'Clinique, salle 2',
          documentsToBring: 'Carnet; analyses',
        },
      ],
      at('2026-12-25T08:00:00Z'),
    );
    expect(ics.startsWith('BEGIN:VCALENDAR\r\n')).toBe(true);
    expect(ics.endsWith('END:VCALENDAR\r\n')).toBe(true);
    expect(ics).toContain('DTSTART:20261231T100000Z');
    expect(ics).toContain('DTEND:20261231T110000Z');
    expect(ics).toContain('SUMMARY:Rendez-vous Salissa');
    expect(ics).toContain('LOCATION:Clinique\\, salle 2');
    expect(ics).toContain('UID:abc@salissa');
    expect(ics).not.toMatch(/[^\r]\n/);
  });
});
