import { test, expect } from '@playwright/test'

test('Lucci V2 keeps its own edits and exports after playback', async ({
  page,
}) => {
  const errors: string[] = []
  page.on('pageerror', (e) => errors.push(e.message))
  await page.goto(
    'http://localhost:4173/?character=rob_lucci_hybrid_v2#/studio',
  )
  const button = (name: string) =>
    page.getByRole('button', { name, exact: true })
  await expect(button('tail')).toHaveAttribute('aria-pressed', 'true')
  await button('tail').click()
  await page.reload()
  await expect(button('tail')).toHaveAttribute('aria-pressed', 'false')
  await button('Human').click()
  await expect(button('tail')).toHaveCount(0)
  await button('Hybrid V2').click()
  await expect(button('tail')).toHaveAttribute('aria-pressed', 'false')
  await button('tail').click()
  for (const action of ['Grip', 'Run', 'Crouch']) {
    await button(action).click()
    await expect(button(action)).toHaveAttribute('aria-pressed', 'true')
  }
  await button('Walk').click()
  await button('Pause').click()
  await button('Rest').click()
  const download = page.waitForEvent('download')
  await button('Export GLB').click()
  expect(await (await download).failure()).toBeNull()
  expect(errors).toEqual([])
})

test('Anime models carry the current character and edits into the Studio viewport', async ({
  page,
}) => {
  const errors: string[] = []
  page.on('pageerror', (error) => errors.push(error.message))
  await page.goto(
    'http://localhost:4173/?character=rob_lucci_hybrid_v2#/studio',
  )
  const button = (name: string) =>
    page.getByRole('button', { name, exact: true })
  await button('hat').click()
  for (const collection of ['one-piece/v1', 'naruto/v2', 'naruto/v1']) {
    if (collection !== 'one-piece/v1')
      await page
        .getByLabel('Collection', { exact: true })
        .selectOption(collection)
    const heading = page.locator('.cast-editor aside h2')
    await expect(heading).toBeVisible()
    const character = await heading.innerText()
    await button('Open in Studio').click()
    await expect(
      page.getByTestId('viewport-container').locator('canvas'),
    ).toBeVisible()
    await expect(heading).toHaveText(character)
    await page.getByTestId('cam-focus-face').click()
    if (collection === 'one-piece/v1') {
      await expect(button('hat')).toHaveAttribute('aria-pressed', 'false')
      await button('hat').click()
      await button('Walk').click()
      await button('Rest').click()
    }
    await button('← Anime models').click()
    await expect(page.getByLabel('Collection', { exact: true })).toHaveValue(
      collection,
    )
    if (collection === 'one-piece/v1')
      await expect(button('hat')).toHaveAttribute('aria-pressed', 'true')
  }
  expect(errors).toEqual([])
})
