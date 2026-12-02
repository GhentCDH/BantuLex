// Timestamps are stored in UTC without a zone ("YYYY-MM-DD HH:MM:SS": SQLite CURRENT_TIMESTAMP, and undone_at
// written by the bulk API). The admin shows them in the browser's time zone, with the zone's name.

/** Columns that hold such a UTC timestamp. */
export const TIMESTAMP_FIELDS = new Set(['created_at', 'updated_at', 'undone_at']);

const STORED = /^(\d{4})-(\d{2})-(\d{2})[ T](\d{2}):(\d{2})(?::(\d{2})(?:\.\d+)?)?(Z|[+-]\d{2}:?\d{2})?$/;

/** The instant of a stored timestamp; a value without a zone is UTC. Null for anything else. */
export function storedInstant(value: unknown): Date | null {
  const m = typeof value === 'string' ? STORED.exec(value.trim()) : null;
  if (!m) return null;
  const d = m[7] ? new Date(value as string) : new Date(Date.UTC(+m[1], +m[2] - 1, +m[3], +m[4], +m[5], +(m[6] ?? 0)));
  return Number.isNaN(d.getTime()) ? null : d;
}

const parts = (d: Date) => Object.fromEntries(new Intl.DateTimeFormat('en-GB', {
  year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', second: '2-digit',
  hourCycle: 'h23', timeZoneName: 'short',
}).formatToParts(d).map(p => [p.type, p.value]));

/** "2026-11-30 13:35:32 CET": the stored value in the browser's time zone; other values are returned unchanged. */
export function localTime(value: unknown): string {
  const d = storedInstant(value);
  if (!d) return value == null ? '' : String(value);
  const p = parts(d);
  return `${p.year}-${p.month}-${p.day} ${p.hour}:${p.minute}:${p.second} ${p.timeZoneName}`;
}

/** Tooltip with the stored value, e.g. "Stored as 2026-11-30 12:35:32 UTC". */
export function storedTitle(value: unknown): string | undefined {
  const d = storedInstant(value);
  return d ? `Stored as ${d.toISOString().slice(0, 19).replace('T', ' ')} UTC` : undefined;
}

/** The field name of a Crouton uischema element or table column ("#/properties/created_at" → "created_at"). */
export function fieldOf(element: any): string | undefined {
  const scope = typeof element?.scope === 'string' ? element.scope : undefined;
  return scope ? scope.split('/').pop() : element?.id ?? element?.field;
}
