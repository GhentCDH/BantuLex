import type { ResourceHooks } from '@ghentcdh/crouton-api';
import { rewriteLabelFilters, type RawSql } from '../../label-filters.js';

const hooks: ResourceHooks = {
  /** Contributor, reliability and the structures are filtered by their label (see label-filters.ts). */
  beforeFindAll: async (params, ctx) => ({
    ...params,
    filter: await rewriteLabelFilters('reconstruction', params.filter ?? [], ctx.prisma as RawSql),
  }),
};

export default hooks;
