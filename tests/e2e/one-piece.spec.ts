import { test, expect } from '@playwright/test'

test('Versioned anime collections switch independently', async ({ page }) => {
  const errors: string[] = []
  page.on('pageerror', (e) => errors.push(e.message))
  await page.addInitScript(() => sessionStorage.setItem('morphora.intro.seen', '1'))
  await page.goto('http://localhost:4173/#/studio')
  await page.getByRole('button', { name: /Anime models/i }).click()
  const collection = page.getByLabel('Collection', { exact: true })
  await collection.selectOption('naruto/v1')
  await expect(page.getByText('Body only · Clay')).toBeVisible()
  const loading = page.waitForResponse((r) => r.url().endsWith('/studio-cast/Rob_Lucci.glb'))
  await collection.selectOption('one-piece/v1')
  expect((await loading).status()).toBe(200)
  const press = (name: string) => page.getByRole('button', { name, exact: true }).click()
  await press('Walk')
  await press('Hybrid')
  await press('Leopard')
  await press('Pause')
  await press('Rest')
  await expect(page.getByRole('button', { name: 'Export GLB' })).toBeEnabled()
  await page.getByLabel('One Piece roster').selectOption('npc')
  await page.getByLabel('NPC', { exact: true }).selectOption('Gate guard')
  await press('Work')
  await expect(page.getByRole('heading', { name: 'Gate guard' })).toBeVisible()
  await collection.selectOption('naruto/v2')
  await expect(page.locator('.cast-preview h2')).toHaveText('Naruto V2')
  await expect(collection.locator('option')).toHaveText([
    'Naruto V1', 'Naruto V2', 'One Piece V1', 'One Piece V2', 'Attack on Titan V1'
  ])
  await collection.selectOption('attack-on-titan/v1')
  await expect(page.getByRole('heading', {name:'Annie'})).toBeVisible()
  await collection.selectOption('one-piece/v2')
  await expect(page.locator('.cast-preview h2')).toHaveText('Luffy')
  await expect(page.getByRole('button', {name: 'Naruto V2'})).toHaveCount(0)
  for (const clip of ['Idle','Walk','Run','Sprint','Jump']) {
    await press(clip)
    await press('Pause')
    await expect(page.getByRole('button',{name:clip,exact:true})).toHaveAttribute('aria-pressed','true')
    await press('Play')
  }
  await press('Rest')
  expect(errors).toEqual([])
})
