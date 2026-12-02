import {test,expect} from './fixtures';
import type {Page} from '@playwright/test';
// @ts-ignore shared JavaScript helpers
import {copyDatabase,startServer,stopServer,sql} from '../helpers.mjs';
let server:any,db:string;
test.beforeAll(async()=>{const copy=copyDatabase();db=copy.db;server=await startServer(db,copy.dir,14445);});
test.afterAll(async()=>{await stopServer(server.child);});
/** The next list request of a resource that matches `test` on its query. */
const listRequest=(page:Page,resource:string,test:(q:URLSearchParams)=>boolean)=>page.waitForResponse(r=>{
 const url=new URL(r.url());
 return url.pathname===`/api/${resource}`&&r.request().method()==='GET'&&test(url.searchParams);
});
// A new sort returns to page 1 (scripts/patch-crouton.mjs, "sort resets page"); search already did in Crouton 0.2.
test('sorting from page 2 shows page 1 of the sorted list',async({page})=>{
 const uncertain=sql(db,'select id from source where year_uncertain=1 order by id').map((r:any)=>r.id);
 await page.goto('crouton/source?page=2');
 await expect(page.getByRole('button',{name:'Edit',exact:true}).first()).toBeVisible();
 const header=page.getByRole('button',{name:'Year uncertain',exact:true});
 let response=listRequest(page,'source',q=>q.get('sort')==='year_uncertain'&&q.get('sortDir')==='asc');
 await header.click();
 expect(new URL((await response).url()).searchParams.get('page')).toBe('1');
 await expect(page).toHaveURL(/[?&]page=1(&|$)/);
 response=listRequest(page,'source',q=>q.get('sort')==='year_uncertain'&&q.get('sortDir')==='desc');
 await header.click();
 const desc=await response;
 expect(new URL(desc.url()).searchParams.get('page')).toBe('1');
 const rows=(await desc.json()).data;
 expect(rows.slice(0,uncertain.length).map((r:any)=>r.id)).toEqual(uncertain);
});
test('searching from page 2 shows page 1 of the results',async({page})=>{
 const year=sql(db,"select value from collectionyear where value is not null and value<>'' order by id limit 1")[0].value;
 await page.goto('crouton/collectionyear?page=2');
 await expect(page.getByRole('button',{name:'Edit',exact:true}).first()).toBeVisible();
 const response=listRequest(page,'collectionyear',q=>q.get('q')===year);
 await page.getByRole('textbox',{name:'Search...'}).fill(year);
 const found=await response;
 expect(new URL(found.url()).searchParams.get('page')).toBe('1');
 expect((await found.json()).data.length).toBeGreaterThan(0);
 await expect(page.getByRole('cell',{name:year,exact:true}).first()).toBeVisible();
});
