import type { PrismaClient } from '@prisma/client';

/** A table/column that still refers to a record, and how many of its rows do. */
export type Reference = { table: string; column: string; count: number };

const quote = (name: string) => `"${name.replace(/"/g, '""')}"`;

/**
 * Rows that refer to `table`.`id` through a foreign key, read from SQLite's own foreign key list (every relation is
 * `onDelete: NoAction`, so these are exactly the rows that make a delete fail with P2003).
 */
export async function findReferences(prisma: PrismaClient, table: string, id: number): Promise<Reference[]> {
  const tables = await prisma.$queryRawUnsafe<{ name: string }[]>(
    "SELECT name FROM sqlite_master WHERE type = 'table' AND name NOT LIKE 'sqlite_%' AND name NOT LIKE '\\_%' ESCAPE '\\' ORDER BY name",
  );
  const references: Reference[] = [];
  for (const { name } of tables) {
    const keys = await prisma.$queryRawUnsafe<{ table: string; from: string; to: string | null }[]>(`PRAGMA foreign_key_list(${quote(name)})`);
    for (const key of keys) {
      if (key.table !== table) continue;
      const [{ n }] = await prisma.$queryRawUnsafe<{ n: number | bigint }[]>(
        `SELECT COUNT(*) AS n FROM ${quote(name)} WHERE ${quote(key.from)} = ?`,
        id,
      );
      if (Number(n) > 0) references.push({ table: name, column: key.from, count: Number(n) });
    }
  }
  return references;
}

/** "This region (id 11) is still used by 2 place records and 2 location records. Repoint or remove them first." */
export function referencesMessage(table: string, id: number, references: Reference[]): string {
  const repeated = (t: string) => references.filter((r) => r.table === t).length > 1;
  const parts = references
    .slice()
    .sort((a, b) => b.count - a.count || a.table.localeCompare(b.table))
    .map((r) => `${r.count} ${repeated(r.table) ? `${r.table} (${r.column})` : r.table} ${r.count === 1 ? 'record' : 'records'}`);
  const list = parts.length > 1 ? `${parts.slice(0, -1).join(', ')} and ${parts[parts.length - 1]}` : parts[0];
  return `This ${table} (id ${id}) is still used by ${list}. Repoint or remove them first.`;
}

/** The (table, id) of an API delete request (`DELETE /api/<resource>/<id>`); resources are named after their table. */
export function deleteTarget(method: string, path: string): { table: string; id: number } | null {
  const match = method === 'DELETE' ? /^\/api\/([a-z_]+)\/(\d+)$/.exec(path) : null;
  return match ? { table: match[1], id: Number(match[2]) } : null;
}
