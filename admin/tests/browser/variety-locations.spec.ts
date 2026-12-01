import {test,expect} from './fixtures';
// @ts-ignore shared test helpers
import {copyDatabase,startServer,stopServer,sql} from '../helpers.mjs';
let server:any, db:string;
test.beforeAll(async()=>{const copy=copyDatabase();db=copy.db;server=await startServer(db,copy.dir,14445);});
test.afterAll(async()=>{await stopServer(server.child);});

test('variety view lists the locations of its reflexes, and the list shows its countries',async({page})=>{
 const errors:string[]=[]; page.on('pageerror',e=>errors.push(e.message));
 // A variety spoken in several places.
 const v=sql(db,'select variety_id id,count(distinct location_id) n from reflex where location_id is not null group by 1 having n between 2 and 10 order by 2 desc,1 limit 1')[0];
 const location=sql(db,`select l.id,p.name place,c.name country from location l left join place p on p.id=l.place_id left join country c on c.id=l.country_id
   where l.id in (select location_id from reflex where variety_id=?) order by l.id limit 1`,[v.id])[0];
 await page.goto(`crouton/variety?id=${v.id}&event=view`);
 const open=page.locator('dialog[open]');
 const locations=open.locator('.related-table[data-resource=location]');
 await expect(locations.locator('h3')).toContainText('Locations');
 await expect.poll(async()=>(await locations.locator('.related-count').textContent())?.replace(/\D/g,'')).toBe(String(v.n));
 await expect(locations.locator('thead th')).toHaveText(['Record','Place','Region','Country','']);
 const row=locations.locator('tbody tr').first();
 if(location.place) await expect(row.locator('td').nth(1)).toHaveText(location.place);
 if(location.country) await expect(row.locator('td').nth(3)).toHaveText(location.country);
 // The record links to the location's view.
 await row.locator('td').first().getByRole('link').click();
 await expect(page).toHaveURL(new RegExp(`/crouton/location\\?id=${location.id}&event=view$`));
 await expect(open).toHaveCount(1);

 // A variety without located reflexes shows "None".
 const none=sql(db,'select id from variety where id not in (select variety_id from reflex where location_id is not null and variety_id is not null) order by id limit 1')[0];
 await page.goto(`crouton/variety?id=${none.id}&event=view`);
 await expect(page.locator('dialog[open] .related-table[data-resource=location]')).toContainText('None');

 // The varieties list has a Countries column.
 const listed=sql(db,`select v.id,v.name_english from variety v order by v.id limit 25`);
 const withCountry=listed.find((x:any)=>sql(db,'select 1 from reflex r join location l on l.id=r.location_id where r.variety_id=? and l.country_id is not null limit 1',[x.id]).length);
 await page.goto('crouton/variety');
 await expect(page.getByRole('columnheader',{name:'Countries'})).toBeVisible();
 const countries=sql(db,`select group_concat(name,'; ') n from (select distinct c.name from reflex r join location l on l.id=r.location_id join country c on c.id=l.country_id where r.variety_id=? order by 1)`,[withCountry.id])[0].n;
 await expect(page.locator('tbody tr').filter({hasText:countries}).first()).toBeVisible();
 expect(errors).toEqual([]);
});
