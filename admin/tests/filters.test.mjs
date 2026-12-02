import {test} from 'node:test';
import assert from 'node:assert/strict';
import {sql,copyDatabase,startServer,stopServer,request} from './helpers.mjs';
// Crouton 0.2 casts filter values to the column type: integer and foreign-key filters work with `equals`.
// The filter builder keeps the text columns it had before (apps/backend/src/app/filter-builder.ts).
test('integer and foreign-key filters, and the filter builder columns',async()=>{
 const {dir,db}=copyDatabase();const s=await startServer(db,dir,14460);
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
  assert.deepEqual(await builder('reflex'),['term','translation','meaning','part_of_speech','semantic_field','scientific_name']);
  assert.deepEqual(await builder('source'),['author_year','title']);
  assert.equal(await builder('country'),undefined);
 } finally {await stopServer(s.child);}
});
// #58: the reconstructions list filters on the BLR index (number) and on the labels of its relations.
test('reconstruction filters: BLR index ranges and relation labels',async()=>{
 const {dir,db}=copyDatabase();const s=await startServer(db,dir,14461);
 const count=async filter=>{
  const r=await request(s.base,`/reconstruction?pageSize=500&${[].concat(filter).map(f=>'filter='+encodeURIComponent(f)).join('&')}`);
  assert.equal(r.status,200,JSON.stringify(r.body));
  return r.body;
 };
 const n=(query,params)=>sql(db,query,params)[0].n;
 const consonant="COALESCE(NULLIF(concat_ws(' ', c.c1, c.c2, c.c3, c.c4), ''), '#' || c.id)";
 try {
  assert.equal((await count('blr_index:10000:gt')).request.count,n('select count(*) n from reconstruction where blr_index>10000'));
  let r=await count('blr_index:1025:equals');
  assert.equal(r.request.count,1);assert.equal(r.data[0].blr_index,1025);
  assert.equal((await count(['blr_index:100:gt','blr_index:200:lt'])).request.count,n('select count(*) n from reconstruction where blr_index>100 and blr_index<200'));
  // A structure label is shared by several structure rows: 'b d' matches all of them.
  const bd=n(`select count(*) n from reconstruction r join blrconsonantstructure c on c.id=r.consonant_structure_id where ${consonant}='b d'`);
  assert.ok(n(`select count(*) n from blrconsonantstructure c where ${consonant}='b d'`)>1);
  r=await count('consonant_structure_label:b d:equals');
  assert.equal(r.request.count,bd);assert.ok(r.data.every(row=>row.consonant_structure_label==='b d'));
  const withStructure=n('select count(*) n from reconstruction where consonant_structure_id is not null');
  assert.equal((await count('consonant_structure_label:b d:not_equals')).request.count,withStructure-bd);
  const kd=n(`select count(*) n from reconstruction r join blrconsonantstructure c on c.id=r.consonant_structure_id where ${consonant}='k d'`);
  assert.equal((await count('consonant_structure_label:["b d","k d"]:in')).request.count,bd+kd);
  assert.equal((await count('consonant_structure_label:no such label:equals')).request.count,0);
  assert.equal((await count('consonant_structure_label::isnull')).request.count,n('select count(*) n from reconstruction where consonant_structure_id is null'));
  // Reliability values look like numbers; the filter takes the value shown, not the internal id.
  const reliability=sql(db,"select x.value v,count(*) n from reconstruction r join blrreliability x on x.id=r.reliability_id where x.id<>cast(x.value as integer) group by 1 order by 2 desc limit 1")[0];
  r=await count(`reliability_label:${reliability.v}:equals`);
  assert.equal(r.request.count,reliability.n);assert.ok(r.data.every(row=>row.reliability_label===reliability.v));
  const contributor=sql(db,'select x.name v,count(*) n from reconstruction r join blrcontributor x on x.id=r.contributor_id group by 1 order by 2 desc limit 1')[0];
  assert.equal((await count([`contributor_label:${contributor.v}:equals`,'blr_index:10000:gt'])).request.count,
   n('select count(*) n from reconstruction r join blrcontributor x on x.id=r.contributor_id where x.name=? and blr_index>10000',[contributor.v]));
  assert.equal((await count('tone_structure_label:H:contains')).request.count,
   n("select count(*) n from reconstruction r join blrtonestructure t on t.id=r.tone_structure_id where concat_ws(' ',t.t11,t.t12,t.t21,t.t22,t.t3,t.t4) like '%H%'"));
  assert.equal((await request(s.base,'/reconstruction?filter=reliability_label:5:gt')).status,400);
  // Label filters combine with sorting on a label column (its sortId, the related value).
  r=await request(s.base,`/reconstruction?pageSize=500&sort=blrreliability.value&sortDir=desc&filter=${encodeURIComponent('consonant_structure_label:b d:equals')}`);
  assert.equal(r.status,200,JSON.stringify(r.body));
  assert.equal(r.body.request.count,bd);
  const values=r.body.data.map(row=>row.reliability_label).filter(v=>v!=null&&!v.startsWith('#'));
  assert.ok(new Set(values).size>2);assert.deepEqual(values,[...values].sort().reverse());
  // The related-record tables of the lookup resources still filter on the foreign key.
  const id=sql(db,'select reliability_id id from reconstruction where reliability_id is not null limit 1')[0].id;
  assert.equal((await count(`reliability_id:${id}:equals`)).request.count,n('select count(*) n from reconstruction where reliability_id=?',[id]));
  // The builder: BLR index as a number, the relations as dropdowns of their labels.
  const filter=(await request(s.base,'/reconstruction/schemas')).body.schemas.table.ui.options.filter;
  const props=filter.schema.properties;
  assert.deepEqual(Object.keys(props),['blr_index','word','word_tone','english','french','noun_class','distribution',
   'contributor_label','reliability_label','consonant_structure_label','vowel_structure_label','tone_structure_label']);
  assert.equal(props.blr_index['x-field-type'],'number');
  assert.equal(props.reliability_label['x-field-type'],'enum');
  assert.equal(props.reliability_label.title,'Reliability');
  assert.deepEqual(props.reliability_label['x-values'].map(v=>v.value).sort(),sql(db,"select distinct COALESCE(NULLIF(value,''),'#'||id) v from blrreliability").map(r=>r.v).sort());
  assert.ok(props.consonant_structure_label['x-values'].some(v=>v.value==='b d'&&v.label==='b d'));
  assert.equal(props.consonant_structure_label['x-values'].length,n(`select count(distinct ${consonant}) n from blrconsonantstructure c`));
 } finally {await stopServer(s.child);}
});
// #56: a whole number in the search box finds that BLR index; text searches only the visible columns.
test('reconstruction search: a number is an exact BLR index, text skips the hidden note',async()=>{
 const {dir,db}=copyDatabase();const s=await startServer(db,dir,14462);
 const search=async(q,extra='')=>{
  const r=await request(s.base,`/reconstruction?pageSize=500&q=${encodeURIComponent(q)}${extra}`);
  assert.equal(r.status,200,JSON.stringify(r.body));
  return r.body;
 };
 const searched=['word','word_tone','english','french','noun_class','distribution','proto_kk','date_of_entry'];
 const textCount=q=>sql(db,`select count(*) n from reconstruction where ${searched.map(c=>`instr(lower(coalesce(${c},'')),lower(?))>0`).join(' or ')}`,searched.map(()=>q))[0].n;
 try {
  for(const blr of [1025,102,103]) assert.deepEqual((await search(String(blr))).data.map(row=>row.blr_index),[blr]);
  assert.deepEqual((await search(' 1025 ')).data.map(row=>row.blr_index),[1025]);
  // Not the internal id: BLR 3 has another id (see #79).
  const {id}=sql(db,'select id from reconstruction where blr_index=3')[0];
  assert.notEqual(id,3);
  assert.deepEqual((await search(String(id))).data.map(row=>row.blr_index),sql(db,'select blr_index from reconstruction where blr_index=?',[id]).map(r=>r.blr_index));
  assert.equal((await search('99999999')).request.count,0);
  // A new reconstruction is found by its index.
  const next=sql(db,'select max(blr_index)+1 n from reconstruction')[0].n;
  const created=await request(s.base,'/reconstruction','POST',{blr_index:next,word:'searchtest'});
  assert.equal(created.status,201,JSON.stringify(created.body));
  assert.deepEqual((await search(String(next))).data.map(row=>row.id),[created.body.id]);
  assert.equal((await search('1025','&filter=blr_index:2000:gt')).request.count,0);
  // Text searches still work and never return 400.
  assert.ok(textCount('bitter')>0);
  assert.equal((await search('bitter')).request.count,textCount('bitter'));
  for(const q of ['10a','1.5','-3','a:b:equals','%','"']) await search(q);
  // The hidden note is not searched: a piece of note text that is in no searched column finds nothing.
  const notes=sql(db,"select note from reconstruction where length(note)>=12 limit 200").map(r=>r.note.slice(0,12));
  const noteOnly=notes.find(t=>textCount(t)===0);
  assert.ok(noteOnly,'a note text that occurs in no searched column');
  assert.equal((await search(noteOnly)).request.count,0);
 } finally {await stopServer(s.child);}
});
