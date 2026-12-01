import {test,expect} from './fixtures';
// @ts-ignore shared JavaScript helpers
import {copyDatabase,startServer,stopServer,sql} from '../helpers.mjs';
let server:any,db:string;
test.beforeAll(async()=>{const copy=copyDatabase();db=copy.db;server=await startServer(db,copy.dir,14445);});
test.afterAll(async()=>{await stopServer(server.child);});
// A failed delete shows the server's message (scripts/patch-crouton.mjs, "delete error message"), not only
// "Error deleting data".
test('a failed delete shows the server message naming the referencing records',async({page})=>{
 const region=sql(db,'select region_id id,count(*) n from place where region_id is not null group by 1 order by 1 limit 1')[0];
 await page.goto(`crouton/region?id=${region.id}&event=delete`);
 const failed=page.waitForResponse(r=>r.url().endsWith(`/api/region/${region.id}`)&&r.request().method()==='DELETE');
 await page.getByRole('dialog').getByRole('button',{name:'Ok',exact:true}).click();
 const response=await failed;expect(response.status()).toBe(409);
 const {message}=await response.json();
 expect(message).toMatch(new RegExp(`${region.n} place records?`));
 await expect(page.getByText(message)).toBeVisible();
 await expect(page.getByText('Error deleting data')).toHaveCount(0);
 expect(sql(db,'select count(*) n from region where id=?',[region.id])[0].n).toBe(1);
});
