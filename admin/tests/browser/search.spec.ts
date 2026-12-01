import {test,expect,control} from './fixtures';
import type {Page} from '@playwright/test';
// @ts-ignore shared JavaScript helpers
import {copyDatabase,startServer,stopServer,sql} from '../helpers.mjs';
let server:any,db:string;
test.beforeAll(async()=>{const copy=copyDatabase();db=copy.db;server=await startServer(db,copy.dir,14445);});
test.afterAll(async()=>{await stopServer(server.child);});
const listRequest=(page:Page,resource:string,q:string)=>page.waitForResponse(r=>{
 const url=new URL(r.url());
 return url.pathname===`/api/${resource}`&&r.request().method()==='GET'&&url.searchParams.get('q')===q;
});
// The search box finds records by the related names the list shows (operations.findAll.search relation paths).
test('Locations are found by region name, fieldwork consultants by project',async({page})=>{
 const region=sql(db,'select r.name,count(*) n from region r join location l on l.region_id=r.id where r.name is not null group by r.id order by 2 desc limit 1')[0];
 await page.goto('crouton/location');
 await expect(page.getByRole('button',{name:'Edit',exact:true}).first()).toBeVisible();
 let response=listRequest(page,'location',region.name);
 await page.getByRole('textbox',{name:'Search...'}).fill(region.name);
 expect((await (await response).json()).request.count).toBeGreaterThanOrEqual(region.n);
 await expect(page.getByRole('cell',{name:region.name,exact:true}).first()).toBeVisible();
 const project=sql(db,`select p.name from fieldworkconsultant x join fieldwork f on f.id=x.fieldwork_id join project p on p.id=f.project_id
  where p.name is not null order by x.id limit 1`)[0].name;
 await page.goto('crouton/fieldworkconsultant');
 await expect(page.getByRole('button',{name:'Edit',exact:true}).first()).toBeVisible();
 response=listRequest(page,'fieldworkconsultant',project);
 await page.getByRole('textbox',{name:'Search...'}).fill(project);
 expect((await (await response).json()).request.count).toBeGreaterThan(0);
 await expect(page.getByRole('cell').filter({hasText:project}).first()).toBeVisible();
});
// The location picker (coordinate form) searches the same paths and still shows the location's display label.
test('the location picker finds locations by region name',async({page})=>{
 const location=sql(db,`select l.id,r.name region from location l join region r on r.id=l.region_id where r.name is not null order by l.id limit 1`)[0];
 const label=(await (await page.request.get(`${server.base}/location/${location.id}`)).json()).display_label;
 const coordinate=sql(db,'select id from coordinate order by id limit 1')[0].id;
 await page.goto(`crouton/coordinate?id=${coordinate}&event=update`);
 const input=control(page,'location_id');
 const response=page.waitForResponse(r=>new URL(r.url()).pathname==='/api/location'&&new URL(r.url()).searchParams.get('q')===location.region);
 await input.fill(location.region);
 await response;
 await expect(page.getByRole('listbox').getByRole('option').filter({hasText:label}).first()).toBeVisible();
});
