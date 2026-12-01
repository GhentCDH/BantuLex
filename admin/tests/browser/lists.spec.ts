import {test,expect,type Page} from './fixtures';
// @ts-ignore shared JavaScript helpers
import {copyDatabase,startServer,stopServer,sql} from '../helpers.mjs';
// Table options shared by the main lists (reflexes, reconstructions, varieties, sources, fieldwork).
let server:any,db:string;
test.beforeAll(async()=>{const copy=copyDatabase();db=copy.db;server=await startServer(db,copy.dir,14445);});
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

/** Parses Crouton's CSV: `;`-separated, every cell quoted, `""` for a quote, CRLF between records. */
const parseCsv=(text:string)=>{
 const rows:string[][]=[];let row:string[]=[],cell='',quoted=false;
 for(let i=0;i<text.length;i++) {
  const c=text[i];
  if(quoted) {
   if(c==='"'&&text[i+1]==='"') {cell+='"';i++;}
   else if(c==='"') quoted=false;
   else cell+=c;
  }
  else if(c==='"') quoted=true;
  else if(c===';') {row.push(cell);cell='';}
  else if(c==='\r'&&text[i+1]==='\n') {row.push(cell);rows.push(row);row=[];cell='';i++;}
  else cell+=c;
 }
 return rows;
};
/** Clicks *Download CSV* and returns the file the browser saves (the blob, captured when its object URL is made). */
const downloadCsv=async(page:Page)=>{
 await page.evaluate(()=>{
  const w=window as any;w.__csv=undefined;
  const create=URL.createObjectURL;
  URL.createObjectURL=(blob:Blob)=>{w.__csv=blob;URL.createObjectURL=create;return create(blob);};
 });
 const download=page.waitForEvent('download',{timeout:60000});
 await page.getByTestId('btn-download-csv').first().click();
 const name=(await download).suggestedFilename();
 const {bom,text}=await page.evaluate(async()=>{
  const blob=(window as any).__csv as Blob;
  const bytes=[...new Uint8Array(await blob.slice(0,3).arrayBuffer())];
  return {bom:bytes.join()==='239,187,191',text:await blob.text()};
 });
 const [header,...rows]=parseCsv(text);
 return {name,bom,header,rows};
};
test('Download CSV exports every row of the filtered, searched and sorted list (#65)',async({page})=>{
 test.setTimeout(120000);
 for(const resource of MAIN_LISTS) {
  await page.goto(`crouton/${resource}`);
  await expect(page.getByTestId('btn-download-csv')).toBeVisible();
 }
 // More rows than the API's 500-row page, filtered and sorted, with the table's labels instead of ids.
 await page.goto('crouton/reconstruction?filter=blr_index:9000:gt&sort=blr_index&sortDir=desc');
 await expect(page.getByText(/of \d+ records/)).toBeVisible();
 let csv=await downloadCsv(page);
 const expected=sql(db,`select r.blr_index,r.word_tone,x.value reliability from reconstruction r
  left join blrreliability x on x.id=r.reliability_id where r.blr_index>9000 order by r.blr_index desc`);
 expect(expected.length).toBeGreaterThan(500);
 expect(csv.name).toBe('reconstruction.csv');
 expect(csv.bom).toBe(true);
 expect(csv.header.slice(0,3)).toEqual(['BLR index','Word tone','Word']);
 expect(csv.rows.map(r=>Number(r[0]))).toEqual(expected.map((r:any)=>r.blr_index));
 // Diacritics and the reliability label (not its id).
 expect(csv.rows.map(r=>r[1])).toEqual(expected.map((r:any)=>r.word_tone ?? ''));
 const reliability=csv.header.indexOf('Reliability');
 expect(csv.rows.map(r=>r[reliability])).toEqual(expected.map((r:any)=>r.reliability ?? ''));
 // The search box applies too.
 await page.goto('crouton/reconstruction?q=1025');
 await expect(page.getByText('of 1 records')).toBeVisible();
 csv=await downloadCsv(page);
 expect(csv.rows.map(r=>r[0])).toEqual(['1025']);
 // The whole reflexes list (about 185,000 rows in 370 requests) is not truncated.
 await page.goto('crouton/reflex');
 await expect(page.getByText(/of \d+ records/)).toBeVisible();
 csv=await downloadCsv(page);
 const reflexes=sql(db,'select count(*) n from reflex')[0].n;
 expect(csv.rows.length).toBe(reflexes);
 expect(new Set(csv.rows.map(r=>r[0])).size).toBe(reflexes);
});
