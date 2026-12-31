import {test,expect} from '@playwright/test';
import {readFile,writeFile} from 'node:fs/promises';
import {importHairBlueprint} from '@character-studio/hair-design';

const dir=process.env.UHE_AUDIT;
for(const [asset,input] of [['crop',process.env.CROP_SHEET],['tie',process.env.TIE_SHEET]] as const){
  test('Apply the complete '+asset+' turnaround as editable hair',async({page})=>{
    test.skip(!input,'Requires local reference sheet');
    test.setTimeout(240000);
    const buffer=await readFile(input!);
    await page.route('https://storage.googleapis.com/**',route=>route.abort());
    await page.addInitScript(()=>sessionStorage.setItem('morphora.intro.seen','1'));
    await page.goto('http://localhost:'+(process.env.CREATOR_TEST_PORT??4173)+'/#/studio');
    const id=(name:string)=>page.getByTestId(name);
    await id('home-create-character').click();
    await id(asset==='crop'?'choose-archetype-male':'choose-archetype-female').click();
    await expect(id('render-stats-bar')).toContainText('Bones 62',{timeout:60000});
    await id('category-imageTo3d').click();
    await id('image-mode-editable').click();
    await id('reference-dropzone').locator('input[type=file]').setInputFiles({name:'portrait.png',mimeType:'image/png',buffer});
    const start=Date.now();
    await id('photo-character-read').click();
    await expect(id('photo-construction')).toContainText('Family',{timeout:75000});
    const readMs=Date.now()-start;
    if(dir)await page.screenshot({path:dir+'/'+asset+'-review.png'});
    const apply=Date.now();
    await id('photo-character-apply').click();
    await expect(id('photo-character-done')).toContainText('Universal Hair draft',{timeout:110000});
    if(dir)await writeFile(dir+'/'+asset+'-time.json',JSON.stringify({readMs,applyMs:Date.now()-apply}));
    if(dir){
      await writeFile(dir+'/'+asset+'-comparison.txt',await id('photo-character-done').innerText());
      const file=page.waitForEvent('download',{timeout:60000});
      await id('export-glb-btn').click();
      const bytes=await readFile(await (await file).path());
      await writeFile(dir+'/'+asset+'.glb',bytes);
      const gltf=JSON.parse(bytes.toString('utf8',20,20+bytes.readUInt32LE(12)));
      const names=gltf.nodes.map((n:{name:string})=>n.name);
      for(const name of ['DesignedTop','DesignedBottom','DesignedShoes','UniversalHair',asset==='crop'?'DesignedSash':'DesignedTopL1'])expect(names).toContain(name);
      if(asset==='crop')expect(names.filter((n:string)=>n?.endsWith('_Scabbard'))).toHaveLength(3);
    }
    const assets=id('clothing-assets');
    await expect(id('sheet-clothing')).toContainText('6 body panels');
    await assets.locator('summary').click();
    await expect(assets).toContainText('trousers');
    await expect(assets).toContainText('boots');
    await expect(assets).toContainText(asset==='crop'?'sheathedSword':'jacket');
    if(dir){
      await assets.scrollIntoViewIfNeeded();
      await page.screenshot({path:dir+'/'+asset+'-assets.png'});
    }
    await assets.getByRole('button',{name:'Save',exact:true}).first().click();
    await expect(assets).toContainText('Wear saved');
    await id('category-hair').click();
    await expect(id('hair-lock')).toBeVisible();
    await id('hair-reconstruction-inspector').locator('summary').click();
    await expect(id('hair-reconstruction-inspector')).toContainText('UniversalHair');
    const saved=page.waitForEvent('download');
    await page.getByText('Export construction plan',{exact:true}).click();
    const path=await (await saved).path();
    const text=await readFile(path,'utf8');
    const plan=importHairBlueprint(text);
    expect(plan.blueprint.locks.length).toBeGreaterThan(0);
    expect(plan.recipes?.length).toBeGreaterThan(1);
    const skip=page.getByText('Skip for now',{exact:true});
    if(await skip.isVisible()) await skip.click();
    const hide=page.getByLabel('Hide reference',{exact:true});
    if(await hide.isVisible()) await hide.click();
    if(dir){
      await writeFile(dir+'/'+asset+'.json',text);
      await id('cam-focus-fullBody').click();

      for(const angle of ['front','threeQuarterRight','right','back','left','threeQuarterLeft']){
        await id('cam-preset-'+angle).click();
        await page.waitForTimeout(1100);
        await page.locator('canvas').first().screenshot({path:dir+'/'+asset+'-'+angle+'.png'});
      }
    }
    if(dir){
      const footer=page.locator('footer');
      const run=footer.getByRole('button',{name:'Run',exact:true});
      const action=await run.isVisible()?'Run':'Walk';
      await footer.getByRole('button',{name:action,exact:true}).click();
      await expect.poll(async()=>Number(await page.getByLabel('Animation timeline').inputValue())).toBeGreaterThan(0);
      await page.waitForTimeout(850);
      await page.locator('canvas').first().screenshot({path:dir+'/'+asset+'-'+action+'.png'});
      await footer.getByRole('button',{name:'Rest',exact:true}).click();
    }
    expect(plan.observations?.length).toBe(6);
    if(asset==='crop'){
      expect(plan.observations?.find(o=>o.view==='front')?.recognized?.style).toBe('tousled');
      expect(plan.family).toBe('shortSpiky');
      expect(plan.blueprint.transfer).toBeUndefined();
      expect(plan.blueprint.cropFit).toBeDefined();
      expect(plan.blueprint.referenceLine?.kind).toBe('angular');
      expect(plan.blueprint.hairline).toEqual(plan.blueprint.referenceLine);
      expect(plan.blueprint.locks.length).toBeGreaterThan(40);
      expect(plan.blueprint.locks.length).toBeLessThanOrEqual(100);
      expect(plan.blueprint.bundles).toHaveLength(0);
      const report=plan.blueprint.comparison!;
      const selected=report.candidates.find(c=>c.name===report.selected)!;
      const baseline=report.candidates.find(c=>c.name==='Original growth')!;
      expect(selected.views.front).toBeGreaterThan(baseline.views.front!);
      expect(selected.boundary!.forehead).toBeLessThan(baseline.boundary!.forehead!);
    }
    await page.getByText('Hair Library',{exact:true}).click();
    await page.getByLabel('Hairstyle name').fill('Sheet draft');
    await page.getByRole('button',{name:'Save hair',exact:true}).click();
    await id('hair-universal-remove').click();
    await page.getByText('Use Sheet draft',{exact:true}).click();
    await expect(id('hair-lock')).toBeVisible();
    if(dir)await page.screenshot({path:dir+'/'+asset+'-reuse.png'});
    await page.getByLabel('Tip · Depth').fill('0.06');
    await page.getByLabel('Tip · Depth').blur();
    if(dir)await page.screenshot({path:dir+'/'+asset+'-edit.png'});
    await id('category-outfits').click();
    if(!await assets.getByText(/Wear saved/).isVisible())await assets.locator('summary').click();
    await assets.getByRole('button',{name:'Remove',exact:true}).first().click();
    await assets.getByText(/Wear saved/).first().click();
    await expect(assets).toContainText(asset==='crop'?'shirt':'jacket');
    if(dir)await page.screenshot({path:dir+'/'+asset+'-clothes-reuse.png'});
  });
}
