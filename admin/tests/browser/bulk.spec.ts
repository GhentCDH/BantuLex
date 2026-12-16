import {test,expect} from './fixtures';
// @ts-ignore shared test helpers
import {copyDatabase,startServer,stopServer,sql} from '../helpers.mjs';
import ExcelJS from 'exceljs';
let server:any, db:string;
test.beforeAll(async()=>{const copy=copyDatabase();db=copy.db;server=await startServer(db,copy.dir,14445);});
test.afterAll(async()=>{await stopServer(server.child);});

test('bulk import wizard: template, links, upload, check, process and undo',async({page})=>{
 const errors:string[]=[]; page.on('pageerror',e=>errors.push(e.message));
 const before=sql(db,'select count(*) n from reflex')[0].n;
 await page.goto('crouton/bulk-import');
 await page.evaluate(()=>localStorage.removeItem('bantulex-bulk-draft'));
 await page.reload();
 await expect(page.getByRole('link',{name:'Reflexes import',exact:true})).toBeVisible();

 // 1. Template: headers with comments, filled in like a researcher would.
 // The browser runs on the host (CDP), where Playwright cannot read the downloaded file; the template is a blob
 // built in the page, so it is read from the object URL instead.
 await page.evaluate(()=>{const create=URL.createObjectURL;URL.createObjectURL=(blob:any)=>{(window as any).__lastBlob=blob;return create(blob);};});
 const download=page.waitForEvent('download');
 await page.getByRole('button',{name:'Download template (.xlsx)'}).click();
 await download;
 const bytes=await page.evaluate(async()=>[...new Uint8Array(await (window as any).__lastBlob.arrayBuffer())]);
 const wb=new ExcelJS.Workbook(); await wb.xlsx.load(Buffer.from(bytes) as any);
 const ws=wb.getWorksheet('Reflexes')!;
 expect(ws.getCell('A1').text).toBe('Term (required)');
 expect(String(ws.getCell('A1').note)).toContain('Required.');
 ws.addRow(['mbúla','pluie','rain',null,null,null,null,'12',null,'368']);
 ws.addRow(['ndzo','maison']);
 ws.addRow(['muntu','personne',null,null,null,null,null,null,null,'3005']);
 const filled=Buffer.from(await wb.xlsx.writeBuffer() as ArrayBuffer);
 await page.getByRole('button',{name:'Next: links ›'}).click();

 // 2. Links.
 const source=page.getByLabel('Source',{exact:true});
 await source.fill('Bastin');
 await page.getByRole('button',{name:/Bastin/}).first().click();
 const location=page.getByLabel('Location',{exact:true});
 await location.fill('Boma');
 await page.getByRole('button',{name:/^Boma, Kongo[- ]Central, DRC/}).click();
 await expect(page.getByText(/Boma, Kongo[- ]Central, DRC #\d+/)).toBeVisible();
 await page.getByRole('button',{name:'Next: upload ›'}).click();

 // 3. Upload and check.
 await page.getByLabel('Upload filled-in template').setInputFiles({name:'bulk.xlsx',mimeType:'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',buffer:filled});
 // In the step summary and above the grid.
 await expect(page.getByText('3 rows',{exact:true}).first()).toBeVisible();
 await expect(page.getByLabel('Translation row 2',{exact:true})).toHaveValue('maison');
 await page.getByRole('button',{name:'Check against the database'}).click();
 await expect(page.getByText(/Check passed: 3 rows; 2 linked to BLR/).first()).toBeVisible();
 expect(sql(db,'select count(*) n from reflex')[0].n).toBe(before);
 await page.getByRole('button',{name:'Next: process ›'}).click();

 // 4. Process (one transaction), then undo.
 await page.getByRole('button',{name:'Process import (3 reflexes)'}).click();
 await page.getByRole('button',{name:'Process import',exact:true}).click();
 // Inline and as a notification.
 await expect(page.getByText(/Imported 3 reflexes as bulk import #/).first()).toBeVisible();
 expect(sql(db,'select count(*) n from reflex')[0].n).toBe(before+3);

 const row=page.locator('table.table').last().locator('tbody tr').first();
 await expect(row).toContainText(/\d{4} \d{2} \d{2} - \d{2}h \d{2}/);
 await row.getByRole('button',{name:'Undo'}).click();
 await page.getByRole('button',{name:'Undo import'}).click();
 await expect(row).toContainText('undone');
 expect(sql(db,'select count(*) n from reflex')[0].n).toBe(before);
 expect(errors).toEqual([]);
});
