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
test('main lists have Download CSV; its 500-row pages are served whole (#65)',async()=>{
 const {dir,db}=copyDatabase();const s=await startServer(db,dir,14464);
 try {
  for(const resource of MAIN_LISTS) {
   const options=(await request(s.base,`/${resource}/schemas`)).body.schemas.table.ui.options;
   assert.deepEqual(options.download,{csv:true},resource);
  }
  // Crouton's CSV export loads pages of 500 and stops at the first shorter page, so the API must serve 500 rows.
  const r=await request(s.base,'/reflex?pageSize=500&page=2');
  assert.equal(r.status,200);
  assert.equal(r.body.data.length,500);
 } finally {await stopServer(s.child);}
});
