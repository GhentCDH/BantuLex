import {test} from 'node:test';
import assert from 'node:assert/strict';
import {sql,copyDatabase,startServer,stopServer,request} from './helpers.mjs';
// Crouton 0.2 casts filter values to the column type: integer and foreign-key filters work with `equals`.
// The filter builder keeps the text columns it had before (apps/backend/src/app/filter-builder.ts).
test('integer and foreign-key filters, and the filter builder columns',async()=>{
 const {dir,db}=copyDatabase();const s=await startServer(db,dir,14450);
 try {
  const blr=sql(db,'select blr_index from reconstruction where blr_index is not null order by blr_index limit 1')[0].blr_index;
  let r=await request(s.base,`/reconstruction?filter=blr_index:${blr}:equals`);
  assert.equal(r.status,200,JSON.stringify(r.body));
  assert.ok(r.body.data.length>0&&r.body.data.every(row=>row.blr_index===blr));
  const variety=sql(db,'select variety_id id,count(*) n from reflex where variety_id is not null group by 1 order by 2 desc limit 1')[0];
  r=await request(s.base,`/reflex?pageSize=1&filter=variety_id:${variety.id}:equals`);
  assert.equal(r.status,200,JSON.stringify(r.body));
  assert.equal(r.body.request.count,variety.n);
  assert.equal((await request(s.base,'/reconstruction?filter=blr_index:abc:equals')).status,400);
  const builder=async resource=>{
   const filter=(await request(s.base,`/${resource}/schemas`)).body.schemas.table.ui.options.filter;
   return filter&&Object.keys(filter.schema.properties);
  };
  assert.deepEqual(await builder('reflex'),['term','translation','meaning','scientific_name','semantic_field','part_of_speech']);
  assert.deepEqual(await builder('source'),['author_year','title']);
  assert.equal(await builder('country'),undefined);
 } finally {await stopServer(s.child);}
});
