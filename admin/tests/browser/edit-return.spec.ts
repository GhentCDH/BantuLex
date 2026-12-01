import {test,expect,control} from './fixtures';
// @ts-ignore shared test helpers
import {copyDatabase,startServer,stopServer,sql} from '../helpers.mjs';
let server:any, db:string;
test.beforeAll(async()=>{const copy=copyDatabase();db=copy.db;server=await startServer(db,copy.dir,14445);});
test.afterAll(async()=>{await stopServer(server.child);});
const coordinateOf=()=>sql(db,'select id,location_id from coordinate where location_id is not null order by id limit 1')[0];
const viewUrl=(id:number)=>new RegExp(`/crouton/location\\?id=${id}&event=view$`);

test('Save on an edit opened from a detail view returns to that view with fresh values',async({page})=>{
 const errors:string[]=[]; page.on('pageerror',e=>errors.push(e.message));
 const c=coordinateOf();
 await page.goto(`crouton/location?id=${c.location_id}&event=view`);
 const open=page.locator('dialog[open]');
 const coordinates=open.locator('.related-table[data-resource=coordinate]');
 const row=coordinates.locator('tbody tr').filter({has:page.locator(`a[href*="id=${c.id}&event=view"]`)});
 await row.getByRole('link',{name:'Edit',exact:true}).click();
 await expect(page).toHaveURL(new RegExp(`/crouton/coordinate\\?id=${c.id}&event=update&from=`));
 const latitude=control(open,'latitude');
 await expect(latitude).toBeVisible();
 await latitude.fill('-12.3456');
 await page.getByRole('button',{name:'Save',exact:true}).click();
 await expect(page).toHaveURL(viewUrl(c.location_id));
 await expect(open).toHaveCount(1);
 await expect(open.locator('.related-table[data-resource=coordinate] tbody tr').filter({hasText:'-12.3456'})).toHaveCount(1);
 expect(sql(db,'select latitude from coordinate where id=?',[c.id])[0].latitude).toBe(-12.3456);
 expect(errors).toEqual([]);
});

test('Cancel on an edit opened from a relation link returns to the detail view',async({page})=>{
 const errors:string[]=[]; page.on('pageerror',e=>errors.push(e.message));
 const c=coordinateOf();
 await page.goto(`crouton/coordinate?id=${c.id}&event=view`);
 const open=page.locator('dialog[open]');
 await open.locator('.relation-link[data-resource=location]').getByRole('link',{name:/^Edit /}).click();
 await expect(page).toHaveURL(new RegExp(`/crouton/location\\?id=${c.location_id}&event=update&from=`));
 await expect(open.locator('form')).toBeVisible();
 await page.getByRole('button',{name:'Cancel',exact:true}).click();
 await expect(page).toHaveURL(new RegExp(`/crouton/coordinate\\?id=${c.id}&event=view$`));
 await expect(open).toHaveCount(1);
 await expect(open.locator('.relation-link[data-resource=location]')).toBeVisible();
 expect(errors).toEqual([]);
});

test('Save on an edit opened from a list stays on the list',async({page})=>{
 const errors:string[]=[]; page.on('pageerror',e=>errors.push(e.message));
 await page.goto('crouton/coordinate');
 await page.getByRole('button',{name:'Edit',exact:true}).first().click();
 await expect(page.locator('form')).toBeVisible();
 await page.getByRole('button',{name:'Save',exact:true}).click();
 await expect(page.locator('form')).toHaveCount(0);
 await expect(page).toHaveURL(/\/crouton\/coordinate(\?(?!.*from=).*)?$/);
 expect(errors).toEqual([]);
});
