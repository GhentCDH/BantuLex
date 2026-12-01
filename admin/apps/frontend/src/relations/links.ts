// Routes and requests shared by the relation renderers of the read-only detail view.
import axios from 'axios';

export type RecordEvent = 'view' | 'update' | 'create';

/** Crouton opens a record's modal from the query string of its resource page. */
export const recordRoute = (resource: string, id: number | string | null, event: RecordEvent) =>
  ({ path: `/crouton/${resource}`, query: event === 'create' ? { event } : { id: String(id), event } });

export interface ChildPage { rows: any[]; count: number; totalPages: number }

/** One page of the records of `resource` that match `filter`, e.g. `variety_id:5:equals` or `id:[1,2]:in`. */
export async function childPage(resource: string, filter: string, page: number, pageSize: number, sort = 'id'): Promise<ChildPage> {
  const params = new URLSearchParams({ page: String(page), pageSize: String(pageSize), sort, sortDir: 'asc' });
  params.append('filter', filter);
  const { data } = await axios.get(`/api/${resource}`, { params });
  return { rows: data.data ?? [], count: data.request?.count ?? 0, totalPages: data.request?.totalPages ?? 0 };
}
