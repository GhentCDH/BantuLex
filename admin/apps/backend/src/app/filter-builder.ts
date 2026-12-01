import { Injectable, type CallHandler, type ExecutionContext, type NestInterceptor } from '@nestjs/common';
import type { Request } from 'express';
import { map, type Observable } from 'rxjs';

/**
 * Columns offered by the table's filter builder, per resource. Resources not listed have no filter builder.
 *
 * Crouton 0.2 builds the filter builder from the API's filter allowlist (`operations.findAll.filter`). That list
 * stays wider than this one, because the admin's own pages filter on ids and foreign keys (related-record tables,
 * the reflexes editor, the reconstruction editor's picker). This keeps the builder on the text columns it offered
 * with Crouton's former `layout.table.filterFields`.
 */
export const FILTER_BUILDER_FIELDS: Record<string, readonly string[]> = {
  fieldwork: ['archive', 'data_entered_by'],
  reconstruction: ['word', 'word_tone', 'english', 'french', 'noun_class', 'distribution'],
  reflex: ['term', 'translation', 'meaning', 'part_of_speech', 'semantic_field', 'scientific_name'],
  source: ['author_year', 'title'],
  variety: ['name_english', 'name_bantu', 'branch', 'branch_detailed', 'guthrie_index'],
};

type FilterSchema = {
  schema?: { properties?: Record<string, unknown>; required?: string[] };
  uischema?: { elements?: { scope?: string }[] };
};

/** Limits the filter builder of a resource's table schema (`GET /api/<resource>/schemas`) to FILTER_BUILDER_FIELDS. */
export function limitFilterBuilder(resource: string, body: any) {
  const options = body?.schemas?.table?.ui?.options;
  if (!options?.filter) return body;
  const fields = FILTER_BUILDER_FIELDS[resource];
  if (!fields) {
    delete options.filter;
    return body;
  }
  const filter = options.filter as FilterSchema;
  const keep = (name: string) => fields.includes(name);
  if (filter.schema?.properties) {
    filter.schema.properties = Object.fromEntries(Object.entries(filter.schema.properties).filter(([name]) => keep(name)));
  }
  if (filter.schema?.required) filter.schema.required = filter.schema.required.filter(keep);
  if (filter.uischema?.elements) {
    filter.uischema.elements = filter.uischema.elements.filter((e) => !e.scope || keep(e.scope.split('/').pop() ?? ''));
  }
  return body;
}

@Injectable()
export class FilterBuilderInterceptor implements NestInterceptor {
  intercept(context: ExecutionContext, next: CallHandler): Observable<unknown> {
    const request = context.switchToHttp().getRequest<Request>();
    const match = request.method === 'GET' ? /^\/api\/([^/]+)\/schemas$/.exec(request.path) : null;
    return match ? next.handle().pipe(map((body) => limitFilterBuilder(match[1], body))) : next.handle();
  }
}
