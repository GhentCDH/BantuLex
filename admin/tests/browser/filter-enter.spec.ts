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
const open=async(page:Page,path:string)=>{
 await page.goto(path);
 await expect(page.getByRole('button',{name:'Edit',exact:true}).first()).toBeVisible();
};
// Enter in a filter value applies the filters (scripts/patch-crouton.mjs, "apply on Enter"); filters return to page 1.
test('Enter in the filter panel applies the filters and closes the panel',async({page})=>{
 const tone=sql(db,"select word_tone from reconstruction where word_tone is not null and word_tone<>'' group by 1 having count(*)>1 order by 1 limit 1")[0].word_tone;
 const count=sql(db,'select count(*) n from reconstruction where word_tone like ?',[`%${tone}%`])[0].n;
 await open(page,'crouton/reconstruction?page=2');
 await page.getByRole('button',{name:'Filters',exact:true}).click();
 const panel=page.getByTestId('filter-panel');
 // The first builder field is the BLR index (#58); pick the text column Word tone and `contains` (switching from a
 // number field keeps `equals`).
 await panel.getByRole('combobox').first().click();
 await page.getByRole('option',{name:'Word tone',exact:true}).click();
 await panel.getByRole('combobox').nth(1).click();
 await page.getByRole('option',{name:'contains',exact:true}).click();
 await expect(panel.getByRole('combobox').first()).toHaveText('Word tone');
 const response=listRequest(page,'reconstruction',q=>q.getAll('filter').includes(`word_tone:${tone}:contains`));
 await panel.getByPlaceholder('Enter a value').fill(tone);
 await panel.getByPlaceholder('Enter a value').press('Enter');
 const filtered=await response;
 expect(new URL(filtered.url()).searchParams.get('page')).toBe('1');
 expect((await filtered.json()).request.count).toBe(count);
 await expect(panel).toBeHidden();
 await expect(page).toHaveURL(/filter=word_tone/);
});
test('Enter on the field dropdown opens it instead of applying',async({page})=>{
 await open(page,'crouton/reconstruction');
 await page.getByRole('button',{name:'Filters',exact:true}).click();
 const panel=page.getByTestId('filter-panel');
 let requests=0;page.on('request',r=>{if(new URL(r.url()).pathname==='/api/reconstruction') requests++;});
 const field=panel.getByRole('combobox').first();
 await field.focus();await field.press('Enter');
 await expect(field).toHaveAttribute('aria-expanded','true');
 const option=page.getByRole('option',{name:'Word',exact:true});
 await option.click();
 await expect(field).toHaveText('Word');
 await expect(panel).toBeVisible();
 expect(requests).toBe(0);
});
test('Enter in the column menu filter applies it',async({page})=>{
 const word=sql(db,"select term from reflex where term is not null and term<>'' group by 1 having count(*)>1 order by 1 limit 1")[0].term;
 await open(page,'crouton/reflex?page=2');
 await page.getByTestId('column-menu-term').click({force:true});
 const menu=page.locator('[data-testid="column-menu-panel"]:popover-open');
 await menu.getByText('Filter',{exact:true}).click();
 const response=listRequest(page,'reflex',q=>q.getAll('filter').includes(`term:${word}:contains`));
 await menu.getByPlaceholder('Enter a value').fill(word);
 await menu.getByPlaceholder('Enter a value').press('Enter');
 expect(new URL((await response).url()).searchParams.get('page')).toBe('1');
 await expect(menu).toHaveCount(0);
});
