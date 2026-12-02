import {test} from 'node:test';
import assert from 'node:assert/strict';
import {sql,copyDatabase,startServer,stopServer,request} from './helpers.mjs';
// A delete blocked by a foreign key returns a 409 that names the referencing tables and their row counts
// (apps/backend/src/app/delete-conflict.ts); a record nothing refers to still deletes.
test('a referenced record cannot be deleted, and the 409 names the referencing tables and counts',async()=>{
 const {dir,db}=copyDatabase();const s=await startServer(db,dir,14470);
 try {
  const region=sql(db,`select r.id,(select count(*) from place where region_id=r.id) places,(select count(*) from location where region_id=r.id) locations
   from region r where exists(select 1 from place where region_id=r.id) and exists(select 1 from location where region_id=r.id) order by r.id limit 1`)[0];
  let r=await request(s.base,`/region/${region.id}`,'DELETE');
  assert.equal(r.status,409,JSON.stringify(r.body));
  assert.match(r.body.message,new RegExp(`^This region \\(id ${region.id}\\) is still used by `));
  assert.match(r.body.message,new RegExp(`\\b${region.places} place records?\\b`));
  assert.match(r.body.message,new RegExp(`\\b${region.locations} location records?\\b`));
  assert.match(r.body.message,/Repoint or remove them first\.$/);
  assert.equal(sql(db,'select count(*) n from region where id=?',[region.id])[0].n,1);
  // A reconstruction with linked reflexes.
  const blr=sql(db,'select blr_entry_id id,count(*) n from reflex where blr_entry_id is not null group by 1 order by 1 limit 1')[0];
  r=await request(s.base,`/reconstruction/${blr.id}`,'DELETE');
  assert.equal(r.status,409,JSON.stringify(r.body));
  assert.match(r.body.message,new RegExp(`\\b${blr.n} reflex records?\\b`));
  // A project used by a fieldwork.
  const project=sql(db,'select project_id id,count(*) n from fieldwork where project_id is not null group by 1 order by 1 limit 1')[0];
  r=await request(s.base,`/project/${project.id}`,'DELETE');
  assert.equal(r.status,409,JSON.stringify(r.body));
  assert.match(r.body.message,new RegExp(`\\b${project.n} fieldwork records?\\b`));
  // Other foreign key errors keep the generic message.
  r=await request(s.base,'/place','POST',{name:'Bad reference',region_id:2147483647});
  assert.equal(r.status,409);assert.match(r.body.message,/conflicts with a related record/);
  // Nothing refers to a new region: it deletes.
  const made=(await request(s.base,'/region','POST',{name:'Unreferenced region'})).body;
  r=await request(s.base,`/region/${made.id}`,'DELETE');
  assert.ok([200,204].includes(r.status),JSON.stringify(r.body));
  assert.equal(sql(db,'select count(*) n from region where id=?',[made.id])[0].n,0);
 } finally {await stopServer(s.child);}
});
