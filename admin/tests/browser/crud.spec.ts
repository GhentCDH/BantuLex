import {test,expect,control} from './fixtures';
// @ts-ignore JavaScript integration helpers
import {copyDatabase,startServer,stopServer,inventory,sql} from '../helpers.mjs';
import {readFileSync} from 'node:fs';
const resourceOf=(table:string)=>JSON.parse(readFileSync(`apps/backend/src/app/resources/${table}/resource.json`,'utf8'));
const labelOf=(table:string,column:string)=>resourceOf(table).columns[column].label;
let server:any,db:string;
test.beforeAll(async()=>{const copy=copyDatabase();db=copy.db;server=await startServer(db,copy.dir,14445);});
test.afterAll(async()=>{await stopServer(server.child);});
for(const table of inventory) {
 test(`${table.table}: edit overlay renders every business field and saves`,async({page})=>{
  const errors:string[]=[];page.on('pageerror',e=>errors.push(e.message));
  const resource=resourceOf(table.table);
  test.skip(sql(db,`select count(*) n from "${table.table}"`)[0].n===0,'no rows to edit or view');
  await page.goto(`crouton/${table.table}`);
  // Read-only resources (bulk import batches) have no edit overlay.
  if(resource.operations.update!==false) {
   await page.getByRole('button',{name:'Edit',exact:true}).first().click();
   await expect(page.locator('form')).toBeVisible();
   for(const col of table.columns.filter((c:any)=>!['id','created_at','updated_at'].includes(c.name)&&!resource.columns[c.name]?.hiddenInForm)) {
    await expect(page.locator('form').getByText(labelOf(table.table,col.name),{exact:true}).first()).toBeVisible();
   }
   const field=table.columns.find((c:any)=>c.type==='TEXT'&&!['created_at','updated_at'].includes(c.name));
   if(field) {
    const target=control(page,field.name);
    await expect(target).toBeVisible();
    const value=`Browser ${table.table} bá ɪ`;
    await target.fill(value);
    await page.getByRole('button',{name:'Save',exact:true}).click();
    await expect(page.locator('form')).toHaveCount(0);
    expect(sql(db,`select "${field.name}" as value from "${table.table}" order by id limit 1`)[0].value).toBe(value);
   } else await page.getByRole('button',{name:'Cancel',exact:true}).click();
  }
  await page.getByRole('button',{name:'View',exact:true}).first().click();
  const detail=page.getByRole('dialog');await expect(detail).toBeVisible();
  for(const col of table.columns) {
   // Foreign-key ids are hidden in the view; their name column carries the same label.
   await expect(detail.getByText(labelOf(table.table,col.name),{exact:true}).first()).toBeVisible();
  }
  expect(errors).toEqual([]);
 });
}
