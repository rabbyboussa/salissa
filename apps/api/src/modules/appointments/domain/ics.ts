/**
 * Export calendrier (.ics, RFC 5545). Le titre est neutre : « Rendez-vous Salissa ». Le praticien, le lieu et les
 * documents vont dans le lieu et la description, que la personne emporte dans son propre agenda en toute connaissance.
 */

export interface IcsEvent {
  id: string;
  startsAt: Date;
  durationMin?: number;
  practitioner: string | null;
  location: string | null;
  documentsToBring: string | null;
}

function stamp(date: Date): string {
  return date
    .toISOString()
    .replace(/[-:]/g, '')
    .replace(/\.\d{3}/, '');
}

export function escapeIcsText(value: string): string {
  return value
    .replace(/\\/g, '\\\\')
    .replace(/;/g, '\\;')
    .replace(/,/g, '\\,')
    .replace(/\r\n|\r|\n/g, '\\n');
}

/** Lignes de 75 octets au plus ; la suite commence par une espace (sans couper un caractère UTF-8). */
export function foldLine(line: string): string {
  const parts: string[] = [];
  let current = '';
  let size = 0;
  for (const char of line) {
    const bytes = Buffer.byteLength(char, 'utf8');
    const limit = parts.length === 0 ? 75 : 74; // l'espace de continuation compte aussi
    if (size + bytes > limit) {
      parts.push(current);
      current = '';
      size = 0;
    }
    current += char;
    size += bytes;
  }
  parts.push(current);
  return parts.join('\r\n ');
}

export function buildIcs(events: readonly IcsEvent[], now: Date): string {
  const lines = [
    'BEGIN:VCALENDAR',
    'VERSION:2.0',
    'PRODID:-//Salissa//Rendez-vous//FR',
    'CALSCALE:GREGORIAN',
  ];
  for (const event of events) {
    const end = new Date(event.startsAt.getTime() + (event.durationMin ?? 60) * 60_000);
    const description = [
      event.practitioner ? `Avec : ${event.practitioner}` : null,
      event.documentsToBring ? `À apporter : ${event.documentsToBring}` : null,
    ]
      .filter((part): part is string => part !== null)
      .join('\n');
    lines.push(
      'BEGIN:VEVENT',
      `UID:${event.id}@salissa`,
      `DTSTAMP:${stamp(now)}`,
      `DTSTART:${stamp(event.startsAt)}`,
      `DTEND:${stamp(end)}`,
      `SUMMARY:${escapeIcsText('Rendez-vous Salissa')}`,
    );
    if (event.location) lines.push(`LOCATION:${escapeIcsText(event.location)}`);
    if (description) lines.push(`DESCRIPTION:${escapeIcsText(description)}`);
    lines.push('END:VEVENT');
  }
  lines.push('END:VCALENDAR');
  return lines.map(foldLine).join('\r\n') + '\r\n';
}
