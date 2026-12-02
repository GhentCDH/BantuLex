import {test} from 'node:test';
import assert from 'node:assert/strict';
import {sql,copyDatabase,startServer,stopServer,request} from './helpers.mjs';
// Sorting adds the id as a tiebreaker (scripts/patch-crouton.mjs, "sort id tiebreaker"), so pages are stable.
test('sorted pages are stable: equal values are ordered by id',async()=>{
 const {dir,db}=copyDatabase();const s=await startServer(db,dir,14471);
 try {
  const uncertain=sql(db,'select id from source where year_uncertain=1 order by id').map(r=>r.id);
  assert.ok(uncertain.length>0);
  let r=await request(s.base,`/source?sort=year_uncertain&sortDir=desc&pageSize=${uncertain.length}`);
  assert.equal(r.status,200,JSON.stringify(r.body));
  assert.deepEqual(r.body.data.map(row=>row.id),uncertain);
  // Ascending: the "false" rows first, by id, and page 2 continues page 1.
  const certain=sql(db,'select id from source where year_uncertain=0 order by id limit 40').map(r=>r.id);
  const page1=(await request(s.base,'/source?sort=year_uncertain&sortDir=asc&pageSize=20&page=1')).body.data.map(row=>row.id);
  const page2=(await request(s.base,'/source?sort=year_uncertain&sortDir=asc&pageSize=20&page=2')).body.data.map(row=>row.id);
  assert.deepEqual([...page1,...page2],certain);
  // Sorting on the id itself has no tiebreaker.
  r=await request(s.base,'/source?sort=id&sortDir=desc&pageSize=3');
  assert.deepEqual(r.body.data.map(row=>row.id),sql(db,'select id from source order by id desc limit 3').map(r=>r.id));
 } finally {await stopServer(s.child);}
});
