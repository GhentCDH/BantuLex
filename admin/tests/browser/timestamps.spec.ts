import {test,expect} from './fixtures';
// @ts-ignore shared test helpers
import {copyDatabase,startServer,stopServer,sql,request} from '../helpers.mjs';
import {execFileSync} from 'node:child_process';
/** Runs one writing statement on the database copy (sql() does not commit). */
const write=(db:string,query:string,params:unknown[]=[])=>execFileSync('python3',['-c','import sqlite3,json,sys; c=sqlite3.connect(sys.argv[1]); c.execute(sys.argv[2],json.loads(sys.argv[3])); c.commit()',db,query,JSON.stringify(params)]);
// Timestamps are stored in UTC without a zone; the admin shows them in the browser's time zone.
test.use({timezoneId:'Europe/Brussels'});
let server:any, db:string, batch:{id:number,label:string,source_id:number};
test.beforeAll(async()=>{
 const copy=copyDatabase();db=copy.db;server=await startServer(db,copy.dir,14445);
 // An undone import, with the times of the report in the issue: the label in local time, the stamps in UTC.
 const source_id=sql(db,'select min(id) id from source')[0].id;
 const label='ZZTEST tz 2026 11 30 - 13h 35';
 const saved=await request(server.base,'/bulk/reflex','POST',{label,role:'cited',source:{id:source_id},variety:null,location_id:null,fieldwork_id:null,rows:[{term:'tz-test'}]});
 expect(saved.status,JSON.stringify(saved.body)).toBe(200);
 const id=saved.body.bulkimport_id;
 expect((await request(server.base,`/bulk/imports/${id}/undo`,'POST')).status).toBe(200);
 write(db,"update bulkimport set created_at='2026-11-30 12:35:32', undone_at='2026-11-30 12:35:40' where id=?",[id]);
 batch={id,label,source_id};
});
test.afterAll(async()=>{await stopServer(server.child);});

test('detail view shows created_at in local time, with the stored UTC value as tooltip',async({page})=>{
 const errors:string[]=[]; page.on('pageerror',e=>errors.push(e.message));
 const id=sql(db,'select min(id) id from variety')[0].id;
 // Late in the evening in UTC is already the next day in Brussels.
 write(db,"update variety set created_at='2026-01-15 23:30:00' where id=?",[id]);
 await page.goto(`crouton/variety?id=${id}&event=view`);
 const open=page.locator('dialog[open]');
 const created=open.locator('.timestamp-value').filter({hasText:'Created at'}).locator('time');
 await expect(created).toHaveText('2026-01-16 00:30:00 CET');
 await expect(created).toHaveAttribute('title','Stored as 2026-01-15 23:30:00 UTC');
 // updated_at is set by the database trigger to the current UTC time.
 const updated=sql(db,'select updated_at from variety where id=?',[id])[0].updated_at;
 const local=new Intl.DateTimeFormat('sv-SE',{timeZone:'Europe/Brussels',year:'numeric',month:'2-digit',day:'2-digit',hour:'2-digit',minute:'2-digit',second:'2-digit',hourCycle:'h23'}).format(new Date(updated.replace(' ','T')+'Z'));
 await expect(open.locator('.timestamp-value').filter({hasText:'Updated at'}).locator('time')).toHaveText(new RegExp(`^${local} CES?T$`));
 // Stored values are unchanged.
 expect(sql(db,'select created_at from variety where id=?',[id])[0].created_at).toBe('2026-01-15 23:30:00');
 expect(errors).toEqual([]);
});

test('bulk imports: list, view, previous imports and the source detail use local time',async({page})=>{
 const errors:string[]=[]; page.on('pageerror',e=>errors.push(e.message));
 // Crouton list of bulk imports: the undone_at column.
 await page.goto('crouton/bulkimport');
 const row=page.locator('tr').filter({hasText:batch.label});
 await expect(row.locator('time.timestamp-cell')).toHaveText('2026-11-30 13:35:40 CET');
 // Its detail view.
 await page.goto(`crouton/bulkimport?id=${batch.id}&event=view`);
 const open=page.locator('dialog[open]');
 await expect(open.locator('.timestamp-value').filter({hasText:'Created at'}).locator('time')).toHaveText('2026-11-30 13:35:32 CET');
 await expect(open.locator('.timestamp-value').filter({hasText:'Undone at'}).locator('time')).toHaveText('2026-11-30 13:35:40 CET');
 // Previous imports on the reflexes import page: date, label and undo time in the same zone, undo after the date.
 await page.goto('crouton/bulk-import');
 const prev=page.locator('tr').filter({hasText:batch.label});
 await expect(prev.locator('td').nth(1)).toHaveText('2026-11-30 13:35:32 CET');
 await expect(prev.locator('time.opacity-60')).toHaveText('2026-11-30 13:35:40 CET');
 // The source's bulk imports show the label only, not the UTC creation time.
 await page.goto(`crouton/source?id=${batch.source_id}&event=view`);
 const imports=page.locator('dialog[open] .related-table[data-resource=bulkimport]');
 await expect(imports.locator('tbody tr').filter({hasText:'ZZTEST'}).locator('td').first()).toHaveText(batch.label);
 expect(errors).toEqual([]);
});
