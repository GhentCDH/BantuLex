import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync,readdirSync} from 'node:fs';
import {sql,copyDatabase,startServer,stopServer,request} from './helpers.mjs';
// Computed label columns sort on the Prisma path they declare as `sortId` (scripts/patch-crouton.mjs, "computed column
// sortId", "computed column table sort", "declared sortId"); computed columns without one are not sortable.
const resources=readdirSync('apps/backend/src/app/resources').map(name=>JSON.parse(readFileSync(`apps/backend/src/app/resources/${name}/resource.json`,'utf8')));
const ids=(rows)=>rows.map(r=>r.id);
test('label columns sort on their declared path; other computed columns offer no sort',async()=>{
 const {dir,db}=copyDatabase();const s=await startServer(db,dir,14472);
 try {
  const expectOrder=async(path,query,dir)=>{
   const r=await request(s.base,`${path}&sortDir=${dir}&pageSize=100`);
   assert.equal(r.status,200,JSON.stringify(r.body));
   assert.deepEqual(ids(r.body.data),ids(sql(db,query.replaceAll('DIR',dir)+' limit 100')),`${path} ${dir}`);
  };
  for(const dir of ['asc','desc']) {
   await expectOrder('/place?sort=region.name','select p.id from place p left join region r on r.id=p.region_id order by r.name DIR, p.id',dir);
   await expectOrder('/region?sort=country.name','select x.id from region x left join country c on c.id=x.country_id order by c.name DIR, x.id',dir);
   for(const rel of ['place','region','country'])
    await expectOrder(`/location?sort=${rel}.name`,`select l.id from location l left join ${rel} x on x.id=l.${rel}_id order by x.name DIR, l.id`,dir);
   await expectOrder('/coordinate?sort=location.place.name','select c.id from coordinate c left join location l on l.id=c.location_id left join place p on p.id=l.place_id order by p.name DIR, c.id',dir);
  }
  // The reflex editor displays a computed string but orders by the numeric index.
  const {variety_id}=sql(db,'select variety_id from reflex where variety_id is not null group by variety_id order by count(*) desc limit 1')[0];
  for(const dir of ['asc','desc']) for(const filtered of [false,true]) {
   const filter=filtered ? '&filter=variety_id:'+variety_id+':equals' : '';
   const where=filtered ? 'where r.variety_id='+variety_id : '';
   const expected=sql(db,`select r.id from reflex r left join reconstruction b on b.id=r.blr_entry_id
    ${where} order by b.blr_index ${dir}, r.id limit 40`);
   for(const page of [1,2]) {
    const result=await request(s.base,`/reflex?sort=reconstruction.blr_index&sortDir=${dir}&pageSize=20&page=${page}${filter}`);
    assert.equal(result.status,200);
    assert.deepEqual(ids(result.body.data),ids(expected.slice((page-1)*20,page*20)));
   }
  }
  // The page continues the sorted order.
  const page2=await request(s.base,'/place?sort=region.name&sortDir=asc&pageSize=20&page=2');
  assert.deepEqual(ids(page2.body.data),ids(sql(db,'select p.id from place p left join region r on r.id=p.region_id order by r.name, p.id limit 20 offset 20')));
  // Undeclared sort keys are still ignored (id order).
  for(const sort of ['region_label','region.id']) {
   const r=await request(s.base,`/place?sort=${sort}&sortDir=desc&pageSize=5`);
   assert.equal(r.status,200);assert.deepEqual(ids(r.body.data),ids(sql(db,'select id from place order by id limit 5')),sort);
  }
  // Every declared path sorts (no error), and every table header of a computed column is sortable only with a path.
  for(const resource of resources) {
   const computed=Object.entries(resource.columns).filter(([,c])=>c.computed);
   if(!computed.length) continue;
   const schema=(await request(s.base,`/${resource.route}/schemas`)).body.schemas.table.ui;
   const elements=Object.fromEntries((schema.elements??[]).map(e=>[e.scope?.replace('#/properties/',''),e]));
   for(const [id,column] of computed) {
    const element=elements[id];
    if(!element) continue; // not in the table
    if(column.sortId) {
     assert.equal(element.options.sortId,column.sortId,`${resource.route}.${id} sortId`);
     for(const dir of ['asc','desc']) {
      const r=await request(s.base,`/${resource.route}?sort=${column.sortId}&sortDir=${dir}&pageSize=3`);
      assert.equal(r.status,200,`${resource.route} ${column.sortId}: ${JSON.stringify(r.body)}`);
      assert.equal(r.body.request.sort,column.sortId);
     }
    } else assert.equal(element.options.sortable,false,`${resource.route}.${id} is not sortable`);
   }
  }
 } finally {await stopServer(s.child);}
});
