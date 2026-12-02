// Routes and requests shared by the relation renderers of the read-only detail view.
import axios from 'axios';
import type { Router } from 'vue-router';

export type RecordEvent = 'view' | 'update' | 'create';

/**
 * Crouton opens a record's modal from the query string of its resource page. `from` (the full path of the
 * page the link is on) is kept in the query; when the modal closes, returnToOrigin() goes back to it.
 */
export const recordRoute = (resource: string, id: number | string | null, event: RecordEvent, from?: string) =>
  ({ path: `/crouton/${resource}`, query: { ...(event === 'create' ? { event } : { id: String(id), event }), ...(from ? { from } : {}) } });

/**
 * After Save or Cancel, Crouton closes the modal by dropping `id` and `event` from the query and keeps the rest,
 * so it would stay on the list of the edited resource. A route with a `from` but no `event` returns to `from`
 * (the detail view the edit was opened from), which reopens that view with fresh data.
 */
export function returnToOrigin(router: Router) {
  router.afterEach((to) => {
    const from = to.query.from;
    if (typeof from === 'string' && from.startsWith('/') && !from.startsWith('//') && !to.query.event) router.replace(from);
  });
}

export interface ChildPage { rows: any[]; count: number; totalPages: number }

/** One page of the records of `resource` that match `filter`, e.g. `variety_id:5:equals` or `id:[1,2]:in`. */
export async function childPage(resource: string, filter: string, page: number, pageSize: number, sort = 'id'): Promise<ChildPage> {
  const params = new URLSearchParams({ page: String(page), pageSize: String(pageSize), sort, sortDir: 'asc' });
  params.append('filter', filter);
  const { data } = await axios.get(`/api/${resource}`, { params });
  return { rows: data.data ?? [], count: data.request?.count ?? 0, totalPages: data.request?.totalPages ?? 0 };
}
