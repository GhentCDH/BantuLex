import {test} from 'node:test';
import assert from 'node:assert/strict';
import {sql,copyDatabase,startServer,stopServer,request} from './helpers.mjs';
// Search on related names: operations.findAll.search lists relation paths (place.name, fieldwork.project.name, …);
// scripts/patch-crouton.mjs ("dotted search paths") lets the validator accept them.
test('lists search on the related names they show',async()=>{
 const {dir,db}=copyDatabase();const s=await startServer(db,dir,14473);
 try {
  // The ids that SQLite finds with the same LIKE as Prisma's `contains`, in id order.
  const expectSearch=async(resource,q,query)=>{
   const expected=sql(db,query+' order by 1',Array(query.split('?').length-1).fill(`%${q}%`)).map(r=>r.id);
   assert.ok(expected.length>0,`${resource} ${q}: test data`);
   const r=await request(s.base,`/${resource}?q=${encodeURIComponent(q)}&pageSize=500&sort=id`);
   assert.equal(r.status,200,JSON.stringify(r.body));
   assert.equal(r.body.request.count,expected.length,`${resource} q=${q}`);
   assert.deepEqual(r.body.data.map(row=>row.id),expected.slice(0,500),`${resource} q=${q}`);
  };
  const region=sql(db,'select r.name from region r join location l on l.region_id=r.id where r.name is not null group by r.id order by count(*) desc limit 1')[0].name;
  const country=sql(db,'select c.name from country c join region r on r.country_id=c.id where c.name is not null group by c.id order by count(*) desc limit 1')[0].name;
  const place=sql(db,'select p.name from place p join location l on l.place_id=p.id where length(p.name)>3 order by p.id limit 1')[0].name;
  const location=`select l.id from location l left join place p on p.id=l.place_id left join region r on r.id=l.region_id left join country c on c.id=l.country_id
   where p.name like ? or r.name like ? or c.name like ?`;
  await expectSearch('location',region,location);
  await expectSearch('location',country,location);
  await expectSearch('location',place,location);
  await expectSearch('coordinate',region,`select x.id from coordinate x left join location l on l.id=x.location_id left join place p on p.id=l.place_id
   left join region r on r.id=l.region_id left join country c on c.id=l.country_id
   where x.description like ? or x.coordinate_source like ? or x.enrichment_note like ? or p.name like ? or r.name like ? or c.name like ?`);
  const place2=`select p.id from place p left join region r on r.id=p.region_id left join country c on c.id=r.country_id where p.name like ? or r.name like ? or c.name like ?`;
  await expectSearch('place',region,place2);
  await expectSearch('place',country,place2);
  await expectSearch('region',country,'select x.id from region x left join country c on c.id=x.country_id where x.name like ? or c.name like ?');
  // Fieldwork and its link tables: person, project and year.
  const project=sql(db,'select p.name from project p join fieldwork f on f.project_id=p.id where p.name is not null group by p.id order by count(*) desc limit 1')[0].name;
  const year=sql(db,'select y.value from collectionyear y join fieldwork f on f.collection_year_id=y.id where y.value is not null group by y.id order by count(*) desc limit 1')[0].value;
  const fieldwork=`select f.id from fieldwork f left join project p on p.id=f.project_id left join collectionyear y on y.id=f.collection_year_id
   where f.archive like ? or f.data_entered_by like ? or p.name like ? or y.value like ?`;
  await expectSearch('fieldwork',project,fieldwork);
  await expectSearch('fieldwork',year,fieldwork);
  for(const [table,person,fk] of [['fieldworkconsultant','consultant','consultant_id'],['fieldworkdatacollector','datacollector','data_collector_id']]) {
   const query=`select x.id from ${table} x left join ${person} n on n.id=x.${fk} left join fieldwork f on f.id=x.fieldwork_id
    left join project p on p.id=f.project_id left join collectionyear y on y.id=f.collection_year_id where n.name like ? or p.name like ? or y.value like ?`;
   const name=sql(db,`select n.name from ${person} n join ${table} x on x.${fk}=n.id where length(n.name)>3 order by n.id limit 1`)[0].name;
   const linked=sql(db,`select p.name project,y.value year from ${table} x join fieldwork f on f.id=x.fieldwork_id join project p on p.id=f.project_id
    join collectionyear y on y.id=f.collection_year_id where p.name is not null and y.value is not null order by x.id limit 1`)[0];
   await expectSearch(table,name,query);
   await expectSearch(table,linked.project,query);
   await expectSearch(table,linked.year,query);
  }
  // Explicit lookups: autocompletes keep showing the display label, not the search paths.
  for(const resource of ['location','coordinate','fieldworkconsultant','fieldworkdatacollector']) {
   const r=await request(s.base,`/${resource}?q=${encodeURIComponent(region)}&pageSize=1`);
   assert.equal(r.status,200);
   if(r.body.data[0]) assert.equal(typeof r.body.data[0].display_label,'string');
  }
 } finally {await stopServer(s.child);}
});
