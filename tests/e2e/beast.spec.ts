import {expect,test} from '@playwright/test';

test('Non-human opens Beast in Studio with editable anatomy and undo',async({page})=>{
  await page.addInitScript(()=>sessionStorage.setItem('morphora.intro.seen','1'));
  const base='http://localhost:'+(process.env.CREATOR_TEST_PORT??4173);
  await page.goto(base+'/#/studio');
  for(const id of ['home-create-character','choose-archetype-nonhuman','choose-beast-hybrid']) await page.getByTestId(id).click();
  const control=page.getByTestId('beast-chestDepth-slider');
  await expect(control).toBeVisible({timeout:30000});
  await expect(page.getByTestId('beast-inspector').locator('input[type=range]')).toHaveCount(27);
  await expect(page.getByTestId('beast-notice')).toContainText('Experimental');
  await control.press('End');
  await expect(control).toHaveValue('1');
  await page.getByTestId('btn-undo').click();
  await expect(control).toHaveValue('0');
  const height=page.getByTestId('beast-height-slider');
  await expect(height).toHaveValue('2.2');
  await height.press('Home');
  await expect(height).toHaveValue('1.3');
  await page.goto(base+'/?body=beast_hybrid_v1#/studio');
  await expect(control).toBeVisible({timeout:30000});
  await expect(page.getByTestId('export-glb-btn')).toBeEnabled();
});

test('The direct Beast link says when it cannot open and tries again',async({page})=>{
  await page.addInitScript(()=>sessionStorage.setItem('morphora.intro.seen','1'));
  const base='http://localhost:'+(process.env.CREATOR_TEST_PORT??4173);
  await page.route('**/assets/registry.json',route=>route.abort());
  await page.goto(base+'/?body=beast_hybrid_v1#/studio');
  await expect(page.getByText('Beast Hybrid V1 could not open.')).toBeVisible({timeout:30000});
  await page.unroute('**/assets/registry.json');
  await page.getByRole('button',{name:'Try again',exact:true}).click();
  await expect(page.getByTestId('beast-inspector')).toBeVisible({timeout:30000});
});
