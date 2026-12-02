import {test,expect,type Page} from './fixtures';
// @ts-ignore shared JavaScript helpers
import {copyDatabase,startServer,stopServer} from '../helpers.mjs';
// Table options shared by the main lists (reflexes, reconstructions, varieties, sources, fieldwork).
let server:any;
test.beforeAll(async()=>{const copy=copyDatabase();server=await startServer(copy.db,copy.dir,14445);});
test.afterAll(async()=>{await stopServer(server.child);});
const MAIN_LISTS=['reflex','reconstruction','variety','source','fieldwork'];
/** The table's rows-per-page select (a native select). */
const pager=(page:Page)=>page.locator('select').filter({has:page.locator('option',{hasText:/^100$/})});
test('the main lists offer 10 and 15 rows per page (#63)',async({page})=>{
 for(const resource of MAIN_LISTS) {
  await page.goto(`crouton/${resource}`);
  await expect(page.getByRole('button',{name:'Edit',exact:true}).first()).toBeVisible();
  await expect(pager(page).locator('option')).toHaveText(['10','15','20','50','100']);
  await expect(pager(page)).toHaveValue('20');
  await pager(page).selectOption('15');
  await expect(page).toHaveURL(/pageSize=15/);
  await expect(page.locator('tbody tr')).toHaveCount(15);
 }
 await pager(page).selectOption('10');
 await expect(page).toHaveURL(/pageSize=10/);
 await expect(page.locator('tbody tr')).toHaveCount(10);
});
