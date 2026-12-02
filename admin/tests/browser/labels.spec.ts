import {test,expect} from './fixtures';
// @ts-ignore shared JavaScript helpers
import {copyDatabase,startServer,stopServer,sql} from '../helpers.mjs';
let server:any,db:string;
test.beforeAll(async()=>{const copy=copyDatabase();db=copy.db;server=await startServer(db,copy.dir,14445);});
test.afterAll(async()=>{await stopServer(server.child);});
// The `name` column of the lookup tables is labelled after the entity, in the table, the view and the form.
const labels:Record<string,string>={place:'Place',region:'Region',country:'Country',consultant:'Consultant',datacollector:'Data collector',project:'Project'};
for(const [resource,label] of Object.entries(labels)) {
 test(`${resource}: the name column is labelled "${label}"`,async({page})=>{
  await page.goto(`crouton/${resource}`);
  await expect(page.getByRole('button',{name:'Edit',exact:true}).first()).toBeVisible();
  const headers=page.locator('thead th');
  await expect(headers.filter({hasText:new RegExp(`^${label}$`)})).toHaveCount(1);
  await expect(headers.filter({hasText:/^Name$/})).toHaveCount(0);
  const id=sql(db,`select id from ${resource} where name is not null order by id limit 1`)[0].id;
  await page.goto(`crouton/${resource}?id=${id}&event=update`);
  await expect(page.locator('form [data-control-id="name"]')).toContainText(label);
  await expect(page.locator('form [data-control-id="name"]')).not.toContainText('Name');
 });
}
