import { expect, test, type Page } from '@playwright/test';
import { livePose } from '../fixtures/live-pose';

const url = 'http://localhost:'+(process.env.CREATOR_TEST_PORT ?? 4173);
const endpoint = '**/__morphora/agent/live';

async function fixture(page: Page) {
  const art = livePose();
  const picture = await page.evaluate(({width,height,data}) => {
    const c=document.createElement('canvas');
    c.width=width; c.height=height;
    c.getContext('2d')!.putImageData(new ImageData(new Uint8ClampedArray(data),width,height),0,0);
    return c.toDataURL().split(',')[1]!;
  }, {...art, data:Array.from(art.data)});
  return { name:'Mira.png', mimeType:'image/png', buffer:Buffer.from(picture,'base64') };
}

test.beforeEach(async ({page})=>{
  await page.addInitScript(()=>sessionStorage.setItem('morphora.intro.seen','1'));
  await page.route('**/live-examples/library.json',route=>route.fulfill({json:[]}));
});

test('Live opens from home, generates once, scrubs and replays a saved puppet',async({page})=>{
  const requests:unknown[]=[];
  const file=await fixture(page);
  await page.route(endpoint,route=>{
    if (route.request().method()==='GET') return route.fulfill({json:{state:'available',message:'Connect on first generation'}});
    requests.push(route.request().postDataJSON());
    return route.fulfill({contentType:'image/png',body:file.buffer});
  });
  await page.goto(url+'/#/studio');
  await page.getByTestId('home-live').click();
  const generate=page.getByTestId('live-generate');
  await expect(generate).toBeDisabled();
  await page.getByTestId('live-prompt').fill('Mira wearing a navy jacket');
  await generate.click();
  await expect(page.getByTestId('puppet-passed')).toContainText('16 test poses',{timeout:30000});
  expect(requests).toEqual([{prompt:'Mira wearing a navy jacket'}]);
  await expect(page.getByTestId('puppet-canvas')).toBeVisible();
  await page.getByLabel('Playback speed').selectOption('0.5');
  await page.getByRole('button',{name:'Pause playback'}).click();
  await page.getByLabel('Take position').fill('1.3');
  await expect(page.getByTestId('puppet-timeline')).toContainText('1.30 / 4.40');
  await page.getByTestId('puppet-gesture-wave').click();
  await expect(page.getByTestId('puppet-gesture-wave')).toHaveAttribute('aria-pressed','true');
  await page.getByRole('button',{name:'Replay from start'}).click();
  await expect(page.getByRole('button',{name:'Pause playback'})).toBeVisible();
  await expect(page.getByTestId('avatar-workshop')).toContainText('saved in your local avatar library');
});

test('Live can rig a drawing offline without contacting a generator', async({page})=>{
  const file=await fixture(page);
  let sent=0;
  await page.route(endpoint,route=>{
    if(route.request().method()==='POST') sent++;
    return route.fulfill({status:404});
  });
  await page.goto(url+'/#/studio/live');
  await expect(page.getByTestId('live-studio')).toContainText('T-pose rigging works here');
  await page.getByTestId('live-file').setInputFiles(file);
  await page.getByTestId('live-local').click();
  await expect(page.getByTestId('puppet-canvas')).toHaveAttribute('aria-label','2D puppet of Mira',{timeout:30000});
  expect(sent).toBe(0);
});
