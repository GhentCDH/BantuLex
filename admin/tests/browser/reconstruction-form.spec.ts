import {test,expect} from './fixtures';
// @ts-ignore shared test helpers
import {copyDatabase,startServer,stopServer,sql} from '../helpers.mjs';

let server:any, db:string;
test.beforeAll(async()=>{const copy=copyDatabase();db=copy.db;server=await startServer(db,copy.dir,14445);});
test.afterAll(async()=>{await stopServer(server.child);});

test('create a reconstruction with structures and reflexes in one save',async({page})=>{
 const max=sql(db,'select max(blr_index) m from reconstruction')[0].m;
 const reflex=sql(db,'select id, term from reflex where blr_entry_id is null and term is not null order by id limit 1')[0];

 await page.goto('crouton/reconstruction-form');
 await expect(page.getByRole('heading',{name:'Reconstruction editor'})).toBeVisible();
 const hint=page.getByText('Select at least one reflex and click Create reconstruction');
 await expect(hint).toBeVisible();
 await expect(page.getByText(`BLR ${max+1} — new`)).toBeVisible();

 await page.getByLabel('Word',{exact:true}).fill('test-reconstruction');
 await page.getByLabel('English',{exact:true}).fill('test meaning');
 await page.getByLabel('Word (tone)',{exact:true}).fill('tést');
 // The heading follows the form, as in the public viewer.
 await expect(page.getByRole('heading',{name:'*tést'})).toBeVisible();
 await expect(page.getByText('‘test meaning’')).toBeVisible();
 await page.getByLabel('C₁',{exact:true}).selectOption('b');
 await page.getByLabel('V₁₁',{exact:true}).selectOption('a');
 await page.getByLabel('T₁₁',{exact:true}).selectOption({index:1});
 await page.getByLabel('Zone A').check();

 await page.getByLabel('Search reflexes').fill(reflex.term);
 await page.getByLabel(`Select reflex ${reflex.id}`,{exact:true}).check();
 await expect(page.getByText('1 reflex selected')).toBeVisible();

 await page.getByRole('button',{name:'Create reconstruction'}).click();
 await expect(page).toHaveURL(new RegExp('/crouton/reconstruction-form\\?id=\\d+$'));
 await expect(page.getByRole('button',{name:'Save changes'})).toBeVisible();

 await expect(hint).toHaveCount(0);
 const rec=sql(db,'select * from reconstruction where word=?',['test-reconstruction'])[0];
 expect(rec.blr_index).toBe(max+1);
 expect(rec.distribution).toBe('A');
 expect(rec.consonant_structure_id).not.toBeNull();
 expect(rec.vowel_structure_id).not.toBeNull();
 expect(rec.tone_structure_id).not.toBeNull();
 expect(sql(db,'select blr_entry_id from reflex where id=?',[reflex.id])[0].blr_entry_id).toBe(rec.id);
});

test('a new reconstruction cannot be saved without a reflex',async({page})=>{
 await page.goto('crouton/reconstruction-form');
 await page.getByLabel('Word',{exact:true}).fill('without-reflexes');
 await page.getByRole('button',{name:'Create reconstruction'}).click();
 // Shown next to the button and as a notification.
 await expect(page.getByText('Select at least one reflex.').first()).toBeVisible();
 expect(sql(db,"select count(*) n from reconstruction where word='without-reflexes'")[0].n).toBe(0);
});

test('edit a reconstruction opened by BLR index: fields, header and unlinking a reflex',async({page})=>{
 const rec=sql(db,`select r.id, r.blr_index from reconstruction r
   where (select count(*) from reflex x where x.blr_entry_id=r.id)>=2 order by r.id limit 1`)[0];
 const dropped=sql(db,'select id from reflex where blr_entry_id=? order by id limit 1',[rec.id])[0].id;

 await page.goto('crouton/reconstruction-form');
 await page.getByLabel('BLR index',{exact:true}).fill(String(rec.blr_index));
 await page.getByRole('button',{name:'Open'}).click();
 await expect(page).toHaveURL(new RegExp(`/crouton/reconstruction-form\\?id=${rec.id}$`));
 await expect(page.getByText(`BLR ${rec.blr_index}`,{exact:true})).toBeVisible();

 await page.getByLabel('English',{exact:true}).fill('edited gloss');
 await expect(page.getByText('‘edited gloss’')).toBeVisible();
 await page.getByLabel(`Remove reflex ${dropped}`,{exact:true}).click();
 await expect(page.getByText('unlinked on save')).toBeVisible();
 await page.getByRole('button',{name:'Save changes'}).click();
 await expect(page.getByRole('button',{name:'Save changes'})).toBeDisabled();

 expect(sql(db,'select english from reconstruction where id=?',[rec.id])[0].english).toBe('edited gloss');
 expect(sql(db,'select blr_entry_id from reflex where id=?',[dropped])[0].blr_entry_id).toBeNull();

 await page.reload();
 await expect(page.getByLabel('English',{exact:true})).toHaveValue('edited gloss');
 await expect(page.getByLabel(`Remove reflex ${dropped}`,{exact:true})).toHaveCount(0);
});

test('the Crouton reconstruction view links to the reconstruction form',async({page})=>{
 const rec=sql(db,'select id, blr_index from reconstruction where blr_index is not null order by id limit 1')[0];
 await page.goto(`crouton/reconstruction?id=${rec.id}&event=view`);
 await page.locator('dialog[open]').getByRole('link',{name:'Reconstruction editor'}).click();
 await expect(page).toHaveURL(new RegExp(`/crouton/reconstruction-form\\?id=${rec.id}$`));
 await expect(page.getByText(`BLR ${rec.blr_index}`,{exact:true})).toBeVisible();
});

test('previous and next step through the reconstructions by BLR index',async({page})=>{
 const [first,second]=sql(db,'select id, blr_index from reconstruction where blr_index is not null order by blr_index limit 2');
 await page.goto(`crouton/reconstruction-form?id=${first.id}`);
 await expect(page.getByText(`BLR ${first.blr_index}`,{exact:true})).toBeVisible();
 await expect(page.getByRole('button',{name:'← Previous'})).toBeDisabled();

 await page.getByRole('button',{name:'Next →'}).click();
 await expect(page).toHaveURL(new RegExp(`/crouton/reconstruction-form\\?id=${second.id}$`));
 await expect(page.getByText(`BLR ${second.blr_index}`,{exact:true})).toBeVisible();

 await page.getByRole('button',{name:'← Previous'}).click();
 await expect(page).toHaveURL(new RegExp(`/crouton/reconstruction-form\\?id=${first.id}$`));
});

test('both reflex tables sort by a clicked column',async({page})=>{
 const rec=sql(db,`select r.id from reconstruction r
   where (select count(*) from reflex x where x.blr_entry_id=r.id)>=3 order by r.id limit 1`)[0];
 await page.goto(`crouton/reconstruction-form?id=${rec.id}`);

 const linked=page.getByRole('region',{name:'Linked reflexes'});
 await linked.getByRole('button',{name:'Term'}).click();
 await expect(linked.getByRole('columnheader',{name:/Term/})).toHaveAttribute('aria-sort','ascending');
 const terms=await linked.locator('tbody tr td:first-child a').allTextContents();
 expect(terms).toEqual([...terms].sort((a,b)=>a.localeCompare(b,undefined,{sensitivity:'base',numeric:true})));
 await linked.getByRole('button',{name:'Term'}).click();
 await expect(linked.getByRole('columnheader',{name:/Term/})).toHaveAttribute('aria-sort','descending');

 const picker=page.getByRole('region',{name:'Add reflexes'});
 await picker.getByRole('button',{name:'Term'}).click();
 await expect(picker.getByRole('columnheader',{name:/Term/})).toHaveAttribute('aria-sort','ascending');
 const first=sql(db,'select term from reflex where blr_entry_id is null order by term asc limit 1')[0].term;
 await expect(picker.locator('tbody tr').first().locator('td').nth(2)).toHaveText(first ?? '—');
});
