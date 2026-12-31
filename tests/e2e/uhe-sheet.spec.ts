import { test, expect } from '@playwright/test';
import { readFile } from 'node:fs/promises';

test('a six-head sheet creates native editable locks and exports UniversalHair', async ({page})=>{
  test.skip(!process.env.UHE_SHEET,'Provide the private character sheet via UHE_SHEET.');
  test.setTimeout(240000);
  const errors:string[]=[];
  page.on('pageerror',e=>errors.push(e.message));
  await page.addInitScript(()=>sessionStorage.setItem('morphora.intro.seen','1'));
  await page.goto('http://localhost:'+(process.env.CREATOR_TEST_PORT ?? 4173)+'/#/studio');
  const id=(name:string)=>page.getByTestId(name);
  await id('home-create-character').click();
  await id('choose-archetype-female').click();
  await expect(id('render-stats-bar')).toContainText('Bones 62',{timeout:60000});
  await id('category-imageTo3d').click();
  await id('image-mode-editable').click();
  await id('reference-dropzone').locator('input[type=file]').setInputFiles(process.env.UHE_SHEET!);
  await id('head-sheet').click();
  const sheet=page.getByAltText('Select six heads');
  await expect(sheet).toBeVisible();
  const box=(await sheet.boundingBox())!;
  for(const [x,y,w,h] of [[405,43,78,79],[584,43,85,77],[751,45,86,72],[941,39,89,80],[1143,44,84,73],[1327,42,91,78]] as const){
    await page.mouse.move(box.x+x*box.width/1536,box.y+y*box.height/1024);
    await page.mouse.down();
    await page.mouse.move(box.x+(x+w)*box.width/1536,box.y+(y+h)*box.height/1024);
    await page.mouse.up();
  }
  await page.getByRole('button',{name:'Inspect volume',exact:true}).click();
  await expect(page.getByRole('button',{name:'Volume back'})).toBeVisible();
  await page.getByRole('button',{name:'Fit hair',exact:true}).click();
  await expect(page.getByRole('dialog')).toContainText('1 tie',{timeout:30000});
  if(process.env.UHE_INSPECTION) await page.screenshot({path:process.env.UHE_INSPECTION});
  await page.getByText('Apply and edit hair').click();
  await expect(id('hair-lock')).toBeVisible();
  await expect(id('render-stats-bar')).toContainText('Bones 62',{timeout:60000});
  await id('hair-reconstruction-inspector').locator('summary').click();
  const saved=page.waitForEvent('download');
  await id('hair-inspector-export-json').click();
  const path=await (await saved).path();
  await id('hair-universal-remove').click();
  await id('hair-open-blueprint').setInputFiles(path);
  await expect(id('hair-lock')).toBeVisible();
  await page.getByText('Hair Library',{exact:true}).click();
  await page.getByLabel('Hairstyle name').fill('Reference draft');
  await page.getByRole('button',{name:'Save hair',exact:true}).click();
  await id('hair-universal-remove').click();
  await page.getByText('Use Reference draft',{exact:true}).click();
  await expect(id('hair-lock')).toBeVisible();
  const skip=page.getByText('Skip for now',{exact:true});
  if(await skip.isVisible()) await skip.click();
  const shot=process.env.UHE_STUDIO_SHOT;
  const capture=async (label:string)=>{
    if(!shot) return;
    // Let the Studio camera finish its preset transition.
    await page.waitForTimeout(900);
    await page.screenshot({path:shot.replace(/\.png$/, '-'+label+'.png')});
  };
  await capture('library');
  await id('hair-lock').selectOption({index:Math.floor(await id('hair-lock').locator('option').count()/2)});
  await page.getByLabel('Tip · Depth').fill('0.06');
  await page.getByLabel('Tip · Depth').blur();
  const file=page.waitForEvent('download',{timeout:60000});
  await id('export-glb-btn').click();
  const bytes=await readFile(await (await file).path());
  const gltf=JSON.parse(bytes.toString('utf8',20,20+bytes.readUInt32LE(12)));
  expect(gltf.nodes.map((n:{name:string})=>n.name)).toContain('UniversalHair');
  if(shot) await page.screenshot({path:shot});
  for(const preset of ['right','back','threeQuarterLeft']){
    await id('cam-preset-'+preset).click();
    await capture(preset);
  }
  const walk=page.locator('footer').getByRole('button',{name:'Walk',exact:true});
  await walk.click();
  await expect(walk).toHaveAttribute('aria-pressed','true');
  await expect.poll(async()=>Number(await page.getByLabel('Animation timeline').inputValue())).toBeGreaterThan(0);
  await capture('walk');
  await page.locator('footer').getByRole('button',{name:'Rest',exact:true}).click();
  await expect(id('hair-lock')).toBeVisible();
  expect(errors).toEqual([]);
});

test('review saved solver output in Studio without changing any locks',async({page})=>{
  const prefix=process.env.UHE_REVIEW;
  test.skip(!prefix,'Set UHE_REVIEW to the path prefix of the private fit report.');
  test.setTimeout(180000);
  const errors:string[]=[];
  page.on('pageerror',e=>errors.push(e.message));
  await page.addInitScript(()=>sessionStorage.setItem('morphora.intro.seen','1'));
  await page.goto('http://localhost:'+(process.env.CREATOR_TEST_PORT??4173)+'/#/studio');
  const id=(name:string)=>page.getByTestId(name);
  await id('home-create-character').click();
  await id('choose-archetype-female').click();
  await expect(id('render-stats-bar')).toContainText('Bones 62',{timeout:60000});
  await id('category-hair').click();
  await id('hair-open-blueprint').setInputFiles(prefix+'.json');
  await expect(id('hair-lock')).toBeVisible();
  const skip=page.getByText('Skip for now',{exact:true});
  await skip.waitFor({timeout:75000});
  if(await skip.isVisible()) await skip.click();
  const canvas=page.locator('canvas').first();
  const rect=(await canvas.boundingBox())!;
  expect(rect.height).toBeGreaterThan(300);
  const x=rect.x+rect.width/2,y=rect.y+rect.height/2;
  await id('cam-focus-face').click();
  await page.waitForTimeout(1500);
  await id('cam-zoom-out').click();
  for(const [name,turn] of [['front',0],['quarter',1],['profile',1],['back',2],['opposite',2],['last',1]] as const){
    if(turn){
      await page.mouse.move(x,y);
      await page.mouse.down();
      await page.mouse.move(x+rect.height*turn/8,y,{steps:8});
      await page.mouse.up();
    }
    // Let inertial orbit damping settle before recording the Studio frame.
    await page.waitForTimeout(2400);
    await canvas.screenshot({path:prefix+'-'+name+'.png'});
  }
  expect(errors).toEqual([]);
});
