import type { ResourceHooks } from '@ghentcdh/crouton-api';
import { rewriteLabelFilters, type RawSql } from '../../label-filters.js';

const hooks: ResourceHooks = {
  beforeFindAll: async (params, ctx) => {
    /** Contributor, reliability and the structures are filtered by their label (see label-filters.ts). */
    const filter = await rewriteLabelFilters('reconstruction', params.filter ?? [], ctx.prisma as RawSql);
    // A whole number in the search box is a BLR index: Crouton's search only does `contains` on text columns, so it
    // becomes an exact filter on blr_index instead (not on the internal id, and no text matches).
    const q = params.q?.trim();
    if (q && /^\d+$/.test(q)) return { ...params, q: undefined, filter: [...filter, `blr_index:${q}:equals`] };
    return { ...params, filter };
  },
};

export default hooks;
