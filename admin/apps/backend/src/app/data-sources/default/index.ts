import { PrismaClient } from '@prisma/client';
import { PrismaBetterSqlite3 } from '@prisma/adapter-better-sqlite3';
import { PrismaDataSourceAdapter, type AdapterCrudContext } from '@ghentcdh/crouton-api';
import type { ListRequest } from '@ghentcdh/crouton-core';
import { existsSync } from 'node:fs';
import { databasePath } from '../../../paths.js';

if (!existsSync(databasePath)) throw new Error(`Database does not exist: ${databasePath}`);
export const prisma = new PrismaClient({ adapter: new PrismaBetterSqlite3({url:`file:${databasePath}`,timeout:5000}) });
// No top-level await here: Crouton loads this module with require() (ERR_REQUIRE_ASYNC_MODULE).
// main.ts sets the connection PRAGMAs (foreign_keys, recursive_triggers) before the server listens.
/**
 * Largest page the API serves; the bulk edit grid offers up to this. Keep it at least 500: Crouton's *Download CSV*
 * loads pages of 500 rows and stops at the first shorter page, so a smaller cap would truncate exports.
 */
export const MAX_PAGE_SIZE = 500;
/** Bounds page sizes and gives every list a stable default order. */
class BantuLexAdapter extends PrismaDataSourceAdapter {
  override async findAll(model:string,params:ListRequest,ctx:AdapterCrudContext) {
    return super.findAll(model,{...params,pageSize:Math.min(Math.max(params.pageSize || 25,1),MAX_PAGE_SIZE),sort:params.sort || 'id'},ctx);
  }
  /** A blank reconstruction note is stored as NULL, never as spaces. */
  private withCleanNote(data:unknown) {
    if (!data || typeof data !== 'object' || Array.isArray(data) || !('reconstruction_note' in data)) return data;
    const note=(data as Record<string,unknown>).reconstruction_note;
    return {...data,reconstruction_note:typeof note==='string' ? note.trim() || null : note};
  }
  override async create(model:string,data:unknown,ctx:AdapterCrudContext) {
    if (model==='reflex') data=this.withCleanNote(data);
    return super.create(model,data,ctx);
  }
  override async update(model:string,id:string|number,data:unknown,ctx:AdapterCrudContext) {
    if (model==='reflex') data=this.withCleanNote(data);
    return super.update(model,id,data,ctx);
  }
  override async patch(model:string,id:string|number,data:unknown,ctx:AdapterCrudContext) {
    return this.update(model,id,data,ctx);
  }
}
export default new BantuLexAdapter(prisma);
