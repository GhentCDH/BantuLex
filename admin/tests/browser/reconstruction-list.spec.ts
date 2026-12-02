import {test,expect,type Page} from './fixtures';
// @ts-ignore shared JavaScript helpers
import {copyDatabase,startServer,stopServer,sql} from '../helpers.mjs';
// The Reconstructions list (Crouton's table of the reconstruction resource).
let server:any,db:string;
test.beforeAll(async()=>{const copy=copyDatabase();db=copy.db;server=await startServer(db,copy.dir,14445);});
test.afterAll(async()=>{await stopServer(server.child);});
const n=(query:string,params:unknown[]=[])=>sql(db,query,params)[0].n as number;
const openList=async(page:Page,query='')=>{
 await page.goto(`crouton/reconstruction${query}`);
 await expect(page.getByRole('button',{name:'Edit',exact:true}).first()).toBeVisible();
};
/** Adds a row to the filter builder and applies it. */
const builderFilter=async(page:Page,field:string,operator:string,value:string)=>{
 await page.getByRole('button',{name:'Filters',exact:true}).click();
 const panel=page.getByTestId('filter-panel');
 const combos=panel.getByRole('combobox');
 await combos.nth(0).click();await page.getByRole('option',{name:field,exact:true}).click();
 await combos.nth(1).click();await page.getByRole('option',{name:operator,exact:true}).click();
 if(await combos.count()>2) {await combos.nth(2).click();await page.getByRole('option',{name:value,exact:true}).click();}
 else await panel.getByPlaceholder('Enter a value').fill(value);
 await panel.getByRole('button',{name:'Apply',exact:true}).click();
};
const total=(page:Page,count:number)=>expect(page.getByText(new RegExp(`of ${count} records`))).toBeVisible();

test('filters on the BLR index, relation labels and structures (#58)',async({page})=>{
 await openList(page);
 await builderFilter(page,'BLR index','>','10000');
 await expect(page).toHaveURL(/filter=blr_index%3A10000%3Agt|filter=blr_index:10000:gt/);
 await total(page,n('select count(*) n from reconstruction where blr_index>10000'));
 await openList(page);
 await builderFilter(page,'BLR index','equals','1025');
 await total(page,1);
 // A structure is picked by its label from a dropdown; 'b d' covers every structure row with that label.
 await openList(page);
 await builderFilter(page,'Consonant structure','equals','b d');
 await total(page,n(`select count(*) n from reconstruction r join blrconsonantstructure c on c.id=r.consonant_structure_id
  where concat_ws(' ',c.c1,c.c2,c.c3,c.c4)='b d'`));
 // The column header menu offers the same labels as checkboxes.
 await openList(page);
 await page.getByTestId('column-menu-reliability_label').click();
 const menu=page.getByTestId('column-menu-panel').locator('visible=true');
 await menu.getByText('Filter',{exact:true}).click();
 for(const value of ['5','6']) await menu.locator('label').filter({hasText:new RegExp(`^${value}$`)}).locator('input').check();
 await menu.getByRole('button',{name:'Apply',exact:true}).click();
 await total(page,n("select count(*) n from reconstruction r join blrreliability x on x.id=r.reliability_id where x.value in ('5','6')"));
});
test('the search box finds a BLR index exactly (#56)',async({page})=>{
 await openList(page);
 const search=page.getByRole('textbox',{name:'Search...'});
 await search.fill('1025');
 await expect(page).toHaveURL(/q=1025/);
 await total(page,1);
 await expect(page.getByRole('row').filter({hasText:'1025'})).toHaveCount(1);
 await search.fill('bitter');
 await expect(page).toHaveURL(/q=bitter/);
 await expect(page.getByText(/of \d+ records/)).toBeVisible();
});
test('the list leads with the BLR index, sorted by it; the internal id comes last (#79)',async({page})=>{
 const list=page.waitForRequest(r=>/\/api\/reconstruction\?/.test(r.url()));
 await openList(page);
 expect((await list).url()).toContain('sort=blr_index');
 const headers=(await page.locator('thead th').allInnerTexts()).map(h=>h.trim()).filter(Boolean);
 expect(headers[0]).toBe('BLR index');
 expect(headers.at(-1)).toBe('Internal id');
 expect(headers).not.toContain('Id');
 const first=sql(db,'select blr_index from reconstruction order by blr_index limit 2');
 const rows=page.locator('tbody tr');
 for(const [i,row] of first.entries()) {
  const cells=rows.nth(i).locator('td');
  await expect(cells.first()).toHaveText(String(row.blr_index));
 }
});
