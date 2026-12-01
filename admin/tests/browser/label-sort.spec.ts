import {test,expect} from './fixtures';
import type {Page} from '@playwright/test';
// @ts-ignore shared JavaScript helpers
import {copyDatabase,startServer,stopServer,sql} from '../helpers.mjs';
let server:any,db:string;
test.beforeAll(async()=>{const copy=copyDatabase();db=copy.db;server=await startServer(db,copy.dir,14445);});
test.afterAll(async()=>{await stopServer(server.child);});
const listRequest=(page:Page,resource:string,test:(q:URLSearchParams)=>boolean)=>page.waitForResponse(r=>{
 const url=new URL(r.url());
 return url.pathname===`/api/${resource}`&&r.request().method()==='GET'&&test(url.searchParams);
});
// A computed label column sorts on the path it declares as sortId (here region.name); without one it has no sort.
test('Places sort on the Region column by region name',async({page})=>{
 await page.goto('crouton/place');
 await expect(page.getByRole('button',{name:'Edit',exact:true}).first()).toBeVisible();
 const header=page.getByRole('button',{name:'Region',exact:true});
 for(const dir of ['asc','desc']) {
  const response=listRequest(page,'place',q=>q.get('sort')==='region.name'&&q.get('sortDir')===dir);
  await header.click();
  const rows=(await (await response).json()).data;
  const expected=sql(db,`select p.id,r.name from place p left join region r on r.id=p.region_id order by r.name ${dir}, p.id limit ?`,[rows.length]);
  expect(rows.map((r:any)=>r.id)).toEqual(expected.map((r:any)=>r.id));
  // The column shows the region names in that order (places without a region have no label).
  expect(rows.map((r:any)=>r.region_label??null)).toEqual(expected.map((r:any)=>r.name));
  await expect(page.getByRole('cell').filter({hasText:rows.find((r:any)=>r.region_label)?.region_label}).first()).toBeVisible();
 }
 await expect(page).toHaveURL(/sort=region\.name/);
});
test('label columns without a sort path have no sort',async({page})=>{
 await page.goto('crouton/reconstruction');
 await expect(page.getByRole('button',{name:'Edit',exact:true}).first()).toBeVisible();
 await expect(page.getByRole('button',{name:'Consonant structure',exact:true})).toBeDisabled();
 await expect(page.getByRole('button',{name:'Contributor',exact:true})).toBeEnabled();
 await page.getByTestId('column-menu-consonant_structure_label').click({force:true});
 const menu=page.locator('[data-testid="column-menu-panel"]:popover-open');
 await expect(menu.getByRole('button',{name:'Hide column'})).toBeVisible();
 await expect(menu.getByRole('button',{name:'Sort ascending'})).toHaveCount(0);
});
