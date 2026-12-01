import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {inventory,sql,copyDatabase,startServer,stopServer,request} from './helpers.mjs';
// Detail-view relations: "relation-link" label columns link to the parent record, "related-table" columns list the
// children through the list API, with an `equals` filter on the foreign key.
const resources=Object.fromEntries(inventory.map(t=>[t.table,JSON.parse(readFileSync(`apps/backend/src/app/resources/${t.table}/resource.json`))]));
const calculated=format=>Object.entries(resources).flatMap(([table,r])=>Object.values(r.columns).filter(c=>c.computed&&c.fieldInput?.options?.format===format).map(c=>({table,...c.fieldInput.options})));
const links=calculated('relation-link'),related=calculated('related-table');
// Tables of records linked through another table list ids from the column's own value (options.idList).
const tables=related.filter(t=>!t.idList),idLists=related.filter(t=>t.idList);
const fks=Object.fromEntries(inventory.map(t=>[t.table,t.foreignKeys]));
test('relation columns point at existing resources and foreign keys, both ways',()=>{
 assert.ok(links.length>0&&tables.length>0);
 for(const l of links) assert.equal(fks[l.table][l.idKey],l.linkResource,`${l.table}.${l.idKey} → ${l.linkResource}`);
 for(const t of tables) assert.equal(fks[t.childResource]?.[t.foreignKey],t.table,`${t.childResource}.${t.foreignKey} → ${t.table}`);
 // Every link has its reverse table.
 for(const l of links) assert.ok(tables.some(t=>t.table===l.linkResource&&t.childResource===l.table&&t.foreignKey===l.idKey),`${l.linkResource} lists ${l.table}`);
});
test('related-table query returns exactly the children of a record, paged',async()=>{
 const {dir,db}=copyDatabase();const s=await startServer(db,dir,14448);
 try {
  for(const t of tables) {
   const parent=sql(db,`select "${t.foreignKey}" id,count(*) n from "${t.childResource}" where "${t.foreignKey}" is not null group by 1 order by 2 desc limit 1`)[0];
   if(!parent) continue;
   const r=await request(s.base,`/${t.childResource}?pageSize=5&page=1&filter=${t.foreignKey}:${parent.id}:equals`);
   assert.equal(r.status,200,JSON.stringify(r));
   assert.equal(r.body.request.count,parent.n,`${t.table} → ${t.childResource}`);
   assert.ok(r.body.data.length===Math.min(5,parent.n)&&r.body.data.every(row=>row[t.foreignKey]===parent.id));
  }
 } finally {await stopServer(s.child);}
});
test('variety locations: the distinct locations of its reflexes, listed by id, and its countries',async()=>{
 assert.deepEqual(idLists.map(t=>[t.table,t.childResource]),[['variety','location']]);
 const {dir,db}=copyDatabase();const s=await startServer(db,dir,14461);
 try {
  const v=sql(db,`select variety_id id,count(distinct location_id) n from reflex where location_id is not null group by 1 order by 2 desc,1 limit 1`)[0];
  const expected=sql(db,`select distinct location_id id from reflex where variety_id=? and location_id is not null order by 1`,[v.id]).map(r=>r.id);
  const countries=sql(db,`select distinct c.name from reflex r join location l on l.id=r.location_id join country c on c.id=l.country_id where r.variety_id=? order by 1`,[v.id]).map(r=>r.name);
  const one=await request(s.base,`/variety/${v.id}`);
  assert.equal(one.status,200);
  const ids=JSON.parse(one.body.location_by_reflex);
  assert.deepEqual([...ids].sort((a,b)=>a-b),expected);
  assert.equal(one.body.countries_label,countries.join('; '));
  const r=await request(s.base,`/location?pageSize=5&page=1&filter=${encodeURIComponent(`id:${JSON.stringify(ids)}:in`)}`);
  assert.equal(r.status,200,JSON.stringify(r));
  assert.equal(r.body.request.count,expected.length);
  assert.ok(r.body.data.every(row=>expected.includes(row.id)&&'place_label' in row&&'country_label' in row));
  // A variety without located reflexes has neither.
  const none=sql(db,`select id from variety where id not in (select variety_id from reflex where location_id is not null and variety_id is not null) limit 1`)[0];
  const empty=(await request(s.base,`/variety/${none.id}`)).body;
  assert.equal(empty.location_by_reflex,null);assert.equal(empty.countries_label,null);
  // The list computes both for a page of varieties in one grouped pass each.
  const t0=Date.now();const list=await request(s.base,'/variety?pageSize=100&page=1');const ms=Date.now()-t0;
  assert.equal(list.status,200);assert.equal(list.body.data.length,100);
  assert.ok(list.body.data.some(row=>row.countries_label));
  console.log(`variety list, 100 rows: ${ms} ms`);
  assert.ok(ms<3000,`variety list took ${ms} ms`);
 } finally {await stopServer(s.child);}
});
