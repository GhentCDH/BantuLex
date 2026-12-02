import {test} from 'node:test';
import assert from 'node:assert/strict';
import {copyDatabase,startServer,stopServer,request} from './helpers.mjs';
// Table options of the main lists (layout.table in their resource.json).
const MAIN_LISTS=['reflex','reconstruction','variety','source','fieldwork'];
test('main lists offer 10 and 15 rows per page (#63)',async()=>{
 const {dir,db}=copyDatabase();const s=await startServer(db,dir,14463);
 try {
  for(const resource of MAIN_LISTS) {
   const options=(await request(s.base,`/${resource}/schemas`)).body.schemas.table.ui.options;
   assert.deepEqual(options.pageSizes,[10,15,20,50,100],resource);
   for(const size of [10,15]) {
    const r=await request(s.base,`/${resource}?pageSize=${size}`);
    assert.equal(r.status,200);
    assert.equal(r.body.data.length,Math.min(size,r.body.request.count),resource);
   }
  }
 } finally {await stopServer(s.child);}
});
