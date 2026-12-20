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
