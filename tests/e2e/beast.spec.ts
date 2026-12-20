import {expect,test} from '@playwright/test';

test('Non-human opens Beast in Studio with editable anatomy and undo',async({page})=>{
  await page.addInitScript(()=>sessionStorage.setItem('morphora.intro.seen','1'));
  const base='http://localhost:'+(process.env.CREATOR_TEST_PORT??4173);
  await page.goto(base+'/#/studio');
  for(const id of ['home-create-character','choose-archetype-nonhuman','choose-beast-hybrid']) await page.getByTestId(id).click();
  const control=page.getByTestId('beast-chestDepth-slider');
  await expect(control).toBeVisible({timeout:30000});
  await expect(page.getByTestId('beast-inspector').locator('input[type=range]')).toHaveCount(27);
  await control.press('End');
  await expect(control).toHaveValue('1');
  await page.getByTestId('btn-undo').click();
  await expect(control).toHaveValue('0');
  await page.goto(base+'/?body=beast_hybrid_v1#/studio');
  await expect(control).toBeVisible({timeout:30000});
  await expect(page.getByTestId('bottom-export-glb-btn')).toBeEnabled();
});
