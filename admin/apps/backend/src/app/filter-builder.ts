import { Injectable, type CallHandler, type ExecutionContext, type NestInterceptor } from '@nestjs/common';
import type { Request } from 'express';
import { from, mergeMap, type Observable } from 'rxjs';
import { LABEL_FILTERS, labelOptions, type RawSql } from './label-filters.js';

/**
 * Columns offered by the table's filter builder, per resource. Resources not listed have no filter builder.
 *
 * Crouton 0.2 builds the filter builder from the API's filter allowlist (`operations.findAll.filter`). That list
 * stays wider than this one, because the admin's own pages filter on ids and foreign keys (related-record tables,
 * the reflexes editor, the reconstruction editor's picker). Number columns get =, ≠, > and <. A relation is offered
 * through its label column from label-filters.ts, as a dropdown of the labels shown in the table.
 */
export const FILTER_BUILDER_FIELDS: Record<string, readonly string[]> = {
  fieldwork: ['archive', 'data_entered_by'],
  reconstruction: [
    'blr_index',
    'word',
    'word_tone',
    'english',
    'french',
    'noun_class',
    'distribution',
    'contributor_label',
    'reliability_label',
    'consonant_structure_label',
    'vowel_structure_label',
    'tone_structure_label',
  ],
  reflex: ['term', 'translation', 'meaning', 'part_of_speech', 'semantic_field', 'scientific_name'],
  source: ['author_year', 'title'],
  variety: ['name_english', 'name_bantu', 'branch', 'branch_detailed', 'guthrie_index'],
};

type FilterSchema = {
  schema?: { properties?: Record<string, Record<string, unknown>>; required?: string[] };
  uischema?: { elements?: { scope?: string }[] };
};

/**
 * Limits the filter builder of a resource's table schema (`GET /api/<resource>/schemas`) to FILTER_BUILDER_FIELDS,
 * in that order, and turns label filters into dropdowns of their labels.
 */
export async function limitFilterBuilder(resource: string, body: any, db?: RawSql) {
  const options = body?.schemas?.table?.ui?.options;
  if (!options?.filter) return body;
  const fields = FILTER_BUILDER_FIELDS[resource];
  if (!fields) {
    delete options.filter;
    return body;
  }
  const filter = options.filter as FilterSchema;
  const keep = (name: string) => fields.includes(name);
  const labels = LABEL_FILTERS[resource] ?? {};
  if (filter.schema?.properties) {
    const properties = filter.schema.properties;
    const entries = await Promise.all(
      fields.map(async (name) => {
        const label = labels[name];
        if (!label) return properties[name] ? [[name, properties[name]]] : [];
        if (!db) return [];
        const title = (body.schemas.table.columns as { id: string; label?: string }[] | undefined)?.find((c) => c.id === name)?.label;
        const values = await labelOptions(db, label);
        return [[name, { ...properties[name], type: 'string', title: title ?? properties[name]?.title ?? name, 'x-field-type': 'enum', 'x-values': values }]];
      }),
    );
    filter.schema.properties = Object.fromEntries(entries.flat() as [string, Record<string, unknown>][]);
  }
  if (filter.schema?.required) filter.schema.required = filter.schema.required.filter(keep);
  if (filter.uischema?.elements) {
    filter.uischema.elements = filter.uischema.elements.filter((e) => !e.scope || keep(e.scope.split('/').pop() ?? ''));
  }
  return body;
}

@Injectable()
export class FilterBuilderInterceptor implements NestInterceptor {
  /** `db` reads the labels of label filters (the default datasource's Prisma client). */
  constructor(private readonly db?: RawSql) {}
  intercept(context: ExecutionContext, next: CallHandler): Observable<unknown> {
    const request = context.switchToHttp().getRequest<Request>();
    const match = request.method === 'GET' ? /^\/api\/([^/]+)\/schemas$/.exec(request.path) : null;
    return match ? next.handle().pipe(mergeMap((body) => from(limitFilterBuilder(match[1], body, this.db)))) : next.handle();
  }
}
