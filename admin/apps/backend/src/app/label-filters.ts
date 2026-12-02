import { BadRequestException } from '@nestjs/common';
import { parseFilterString, parseListValue } from '@ghentcdh/crouton-core';

/** Raw SQL access, as on Prisma's client (`ctx.prisma` in hooks). */
export type RawSql = { $queryRawUnsafe<T = unknown>(query: string, ...values: unknown[]): Promise<T> };

type LabelFilter = {
  /** Foreign key on the filtered table. */
  foreignKey: string;
  /** Referenced lookup table. */
  table: string;
  /** Label of a lookup row `x`: the same expression as the `<name>_label` computed column in resource.json. */
  label: string;
};

/**
 * Filters on a relation's label, per resource and computed label column.
 *
 * The table shows a relation as a computed label (`reliability_label`, …); its foreign key holds an internal id that
 * means nothing to users, and several structure rows share one label (`b d`). These filter keys take the label, as
 * shown in the table; `rewriteLabelFilters` turns them into a filter on the foreign key before the query runs.
 */
export const LABEL_FILTERS: Record<string, Record<string, LabelFilter>> = {
  reconstruction: {
    contributor_label: { foreignKey: 'contributor_id', table: 'blrcontributor', label: "COALESCE(NULLIF(x.name, ''), '#' || x.id)" },
    reliability_label: { foreignKey: 'reliability_id', table: 'blrreliability', label: "COALESCE(NULLIF(x.value, ''), '#' || x.id)" },
    consonant_structure_label: {
      foreignKey: 'consonant_structure_id',
      table: 'blrconsonantstructure',
      label: "COALESCE(NULLIF(concat_ws(' ', x.c1, x.c2, x.c3, x.c4), ''), '#' || x.id)",
    },
    vowel_structure_label: {
      foreignKey: 'vowel_structure_id',
      table: 'blrvowelstructure',
      label: "COALESCE(NULLIF(concat_ws(' ', x.v11, x.v12, x.v21, x.v22, x.v3, x.v4), ''), '#' || x.id)",
    },
    tone_structure_label: {
      foreignKey: 'tone_structure_id',
      table: 'blrtonestructure',
      label: "COALESCE(NULLIF(concat_ws(' ', x.t11, x.t12, x.t21, x.t22, x.t3, x.t4), ''), '#' || x.id)",
    },
  },
};

/** The distinct labels of a label filter, sorted, as `{ value, label }` options for the filter builder. */
export async function labelOptions(db: RawSql, filter: LabelFilter) {
  const rows = await db.$queryRawUnsafe<{ label: string }[]>(
    `SELECT DISTINCT ${filter.label} AS label FROM "${filter.table}" x ORDER BY label COLLATE NOCASE`,
  );
  return rows.map(({ label }) => ({ value: label, label }));
}

/** Ids of the lookup rows whose label matches; `like` matches a substring (case-insensitive for ASCII). */
async function matchingIds(db: RawSql, filter: LabelFilter, labels: string[], like = false) {
  if (!labels.length) return [];
  const where = like
    ? labels.map(() => `${filter.label} LIKE '%' || ? || '%'`).join(' OR ')
    : `${filter.label} IN (${labels.map(() => '?').join(', ')})`;
  const rows = await db.$queryRawUnsafe<{ id: number | bigint }[]>(`SELECT x.id AS id FROM "${filter.table}" x WHERE ${where}`, ...labels);
  return rows.map((r) => Number(r.id));
}

/**
 * Rewrites the resource's label filters (`consonant_structure_label:b d:equals`) to foreign-key filters
 * (`consonant_structure_id:[12,57]:in`). Other filters are returned unchanged.
 *
 * equals/in match whole labels, contains a part of the label; not_* exclude those rows (and, like any `NOT IN`,
 * rows without the relation); isnull/isnotnull test the foreign key.
 */
export async function rewriteLabelFilters(resource: string, filters: string[], db: RawSql) {
  const defined = LABEL_FILTERS[resource];
  if (!defined || !filters.length) return filters;
  return Promise.all(
    filters.map(async (raw) => {
      const parsed = parseFilterString(raw);
      const filter = parsed && defined[parsed.field];
      if (!parsed || !filter) return raw;
      const { value, operator } = parsed;
      const fk = (operator: 'in' | 'not_in', ids: number[]) => `${filter.foreignKey}:${JSON.stringify(ids)}:${operator}`;
      const list = () => parseListValue(value).map(String);
      switch (operator) {
        case 'isnull':
        case 'isnotnull':
          return `${filter.foreignKey}::${operator}`;
        case 'equals':
        case 'in': {
          // No matching row: an id that cannot exist, because an empty `in` list is ignored (it would match every row).
          const ids = await matchingIds(db, filter, operator === 'in' ? list() : [value]);
          return fk('in', ids.length ? ids : [-1]);
        }
        case 'not_equals':
        case 'not_in':
          return fk('not_in', await matchingIds(db, filter, operator === 'not_in' ? list() : [value]));
        case 'contains': {
          const ids = await matchingIds(db, filter, [value], true);
          return fk('in', ids.length ? ids : [-1]);
        }
        case 'not_contains':
          return fk('not_in', await matchingIds(db, filter, [value], true));
        default:
          throw new BadRequestException(`Operator "${operator}" is not supported on ${parsed.field}`);
      }
    }),
  );
}
