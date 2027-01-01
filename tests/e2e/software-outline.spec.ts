// P1.9: the software outline gives the scores that today's WebGL render and read-back gives.
// Today's picture is the viewport, scaled. That scaling alone moves today's own scores by several tenths of a percent from
// one window size to the next, so the viewport here is made exactly as large as the picture and nothing is scaled.
// The page runs from source, so it can load both. `OUTLINE_REPORT=1` prints the rows and timings.
import { expect, test } from '@playwright/test';

const url = process.env.CI ? 'http://localhost:4175' : 'http://localhost:5173';

for (const gender of ['male', 'female'] as const) test(`software outline scores match the rendered ones: ${gender}`, async ({ page }) => {
  test.setTimeout(240_000);
  await page.addInitScript(() => sessionStorage.setItem('morphora.intro.seen', '1'));
  await page.setViewportSize({ width: 1600, height: 900 });
  await page.goto(`${url}/#/studio`);
  await page.getByTestId('home-create-character').click();
  await page.getByTestId(`choose-archetype-${gender}`).click();
  await expect(page.getByTestId('render-stats-bar')).toContainText('Bones 62', { timeout: 90_000 });
  const canvasHeight = () => page.evaluate(async (file) => (await import(/* @vite-ignore */ file)).getViewport().gl.domElement.height as number, '/src/agent/viewportHandle.ts');
  await page.evaluate(() => document.fonts.ready.then(() => undefined));
  await expect.poll(canvasHeight).toBeGreaterThan(0);
  /** The canvas, and the space the page gives it. The space follows a resize at once; the canvas can follow seconds later on a slow machine. */
  const heights = () => page.evaluate(async (file) => { const canvas: HTMLCanvasElement = (await import(/* @vite-ignore */ file)).getViewport().gl.domElement; return { actual: canvas.height, space: canvas.parentElement!.getBoundingClientRect().height, viewport: innerHeight }; }, '/src/agent/viewportHandle.ts');
  for (const size of [768, 384]) {
    // The bars can settle taller after a resize, so keep correcting the viewport from the canvas until it is exactly as high as the picture.
    // Correct only once the canvas has caught up with the page, or an old height would be corrected twice.
    await expect.poll(async () => {
      const { actual, space, viewport } = await heights();
      if (actual !== size && Math.abs(actual - space) < 2) {
        await page.setViewportSize({ width: 1600, height: viewport + size - actual });
        await expect.poll(canvasHeight, { timeout: 30_000 }).not.toBe(actual);
      }
      return actual;
    }, { timeout: 60_000 }).toBe(size);
    const { rows, timing, coarse } = await page.evaluate(async ({ size, timed }) => {
      const load = (file: string) => import(/* @vite-ignore */ file);
      const [{ CharacterStage }, { SoftwareStage }, { getActiveCharacterInstance, getCreatorAssembler }, { holdMotion }, { board, boardOverlap, scoreView }, { hairGrid, overlap }, { useCreatorStore }, { getEngine }] = await Promise.all(
        ['/src/photo/stage.ts', '/src/outline/softwareStage.ts', '/src/runtime/runtimeBridge.ts', '/src/photo/holdMotion.ts', '/src/photo/score.ts', '/src/photo/compare.ts', '/src/store/useCreatorStore.ts', '/src/engine/index.ts'].map(load));
      const settle = () => new Promise((done) => setTimeout(done, 250));
      const instance = getActiveCharacterInstance(), assembler = await getCreatorAssembler(), release = holdMotion(), { config } = useCreatorStore.getState();
      await settle();
      // The renderer CI uses puts corners on a coarse grid. Doing the same leaves nothing else that could differ.
      const context = document.createElement('canvas').getContext('webgl2')!, info = context.getExtension('WEBGL_debug_renderer_info');
      const coarse = /SwiftShader/.test(info ? context.getParameter(info.UNMASKED_RENDERER_WEBGL) : '');
      type Masks = { figure: Uint8Array; hair: Uint8Array };
      const stage = new CharacterStage(instance, 1.2), engine = await getEngine(), soft = new SoftwareStage(instance, coarse ? 16 : 0), rust = new SoftwareStage(instance, coarse ? 16 : 0, engine), { height } = config.body, body = { x: 0, y: height / 2, z: 0, half: height * 0.62 };
      const straight = { yaw: 0, pitch: 0 };
      const views = [
        { name: 'head', window: stage.head, turn: straight }, { name: 'head turned', window: stage.head, turn: { yaw: 24, pitch: 8 } }, { name: 'back of head', window: stage.head, behind: true, turn: straight },
        { name: 'body', window: body, turn: straight }, { name: 'body, close lens', window: body, inverse: 0.4, turn: { yaw: -10, pitch: 4 } }, { name: 'body from behind', window: body, behind: true, turn: straight },
      ];
      type View = (typeof views)[number];
      const options = ({ behind, inverse }: View) => ({ size, behind, inverse });
      const today = (v: View): Masks => { stage.turn = v.turn; return { figure: stage.mask(v.window, 'figure', options(v)), hair: stage.mask(v.window, 'hair', options(v)) }; };
      const ours = (v: View): Masks => soft.masks(v.window, options(v), v.turn);
      const grid = ({ name, window }: View, { figure, hair }: Masks) => {
        const k = size / 2 / window.half, unit = name.includes('head') ? 0.11 : height * 0.93;
        return board(name.includes('head') ? 'head' : 'body', { width: size, height: size, lab: new Float32Array(size * size * 3), mask: figure, labels: hair },
          (x: number, y: number) => (name.includes('head') ? [size / 2 + x * unit * k, size / 2 + y * unit * k] : [size / 2 + x * unit * k, size / 2 - (y * unit - height / 2) * k]));
      };
      /** The hair as the match compares it, with the eyes in the middle of the head window. */
      const locks = ({ window }: View, { hair }: Masks) => hairGrid(hair, size, size, { x: size / 2, y: size / 2, unit: (0.11 * size) / 2 / window.half, roll: 0 });
      const goals = views.map((v) => { const masks = today(v); return { board: grid(v, masks), hair: locks(v, masks) }; });
      const shapes: Record<string, () => void> = {
        same: () => {},
        heavier: () => { assembler.setMorph('bodyMass', 0.9); assembler.setMorph('hipWidth', 0.8); },
        longer: () => assembler.setProportions({ ...config.body.proportions, legProportion: 1.08, armProportion: 1.06 }),
      };
      const rows = [];
      for (const [shape, apply] of Object.entries(shapes)) {
        apply(); await settle();
        for (const [i, view] of views.entries()) {
          instance.hair.reset();
          const now = today(view), own = ours(view), fast: Masks = rust.masks(view.window, options(view), view.turn), a = grid(view, now), b = grid(view, own), goal = { view: view.name.includes('head') ? 'headBack' : 'body', board: goals[i]!.board, cells: {}, head: 0.13 };
          const sa = scoreView(goal, a), sb = scoreView(goal, b);
          const equal = (p: Uint8Array, q: Uint8Array) => p.length === q.length && p.every((v, k) => v === q[k]);
          rows.push({
            shape, rust: engine.kind === 'wasm' && equal(own.figure, fast.figure) && equal(own.hair, fast.hair), view: view.name, today: boardOverlap(goals[i]!.board, a) as number, ours: boardOverlap(goals[i]!.board, b) as number, hairToday: overlap(goals[i]!.hair, locks(view, now)) as number, hairOurs: overlap(goals[i]!.hair, locks(view, own)) as number,
            same: boardOverlap(a, b) as number, cardToday: sa.overlap as number, cardOurs: sb.overlap as number, pointsToday: JSON.stringify(sa.points), pointsOurs: JSON.stringify(sb.points), hairPixels: a.labels.reduce((s: number, v: number) => s + v, 0) as number, hairCells: goals[i]!.hair.filter((v: number) => v === 1).length as number,
          });
        }
      }
      const timing: Record<string, unknown> = {};
      if (timed) {
        const time = (f: () => void) => { const t: number[] = []; for (let i = 0; i < 41; i++) { const s = performance.now(); f(); t.push(performance.now() - s); } return t.sort((p, q) => p - q)[20]; };
        const changed = (hair: boolean) => instance.object3D.traverse((o: { isMesh?: boolean; name: string; geometry: { getAttribute(n: string): { needsUpdate: boolean } } }) => { if (o.isMesh && /hair/i.test(o.name) === hair) o.geometry.getAttribute('position').needsUpdate = true; });
        const o = { size };
        stage.turn = straight;
        Object.assign(timing, {
          'new hair, today': time(() => { changed(true); stage.mask(stage.head, 'hair', o); }), 'new hair, TypeScript': time(() => { changed(true); soft.mask(stage.head, 'hair', o); }), 'new hair, Rust': time(() => { changed(true); rust.mask(stage.head, 'hair', o); }),
          'same shapes, new angle, Rust': time(() => { stage.turn = { yaw: stage.turn.yaw + 0.01, pitch: 0 }; rust.mask(stage.head, 'hair', o, stage.turn); }),
          'new body, both masks, today': time(() => { changed(false); today(views[3]!); }), 'new body, both masks, TypeScript': time(() => { changed(false); ours(views[3]!); }), 'new body, both masks, Rust': time(() => { changed(false); rust.masks(views[3]!.window, o, straight); }),
        });
      }
      assembler.setProportions(config.body.proportions);
      for (const name of ['bodyMass', 'hipWidth']) assembler.setMorph(name, config.body.morphs[name] ?? 0);
      release();
      return { rows, timing, coarse };
    }, { size, timed: !!process.env.OUTLINE_REPORT });
    if (process.env.OUTLINE_REPORT) console.log(gender, size, timing, '\n' + rows.map((r) => Object.values(r).map((v) => (typeof v === 'number' ? Number(v.toFixed(5)) : v)).join(' ')).join('\n'));
    expect(rows).toHaveLength(18);
    // The shapes differ from the goal and hair is on the picture, so a renderer that missed either would fail.
    expect(Math.min(...rows.map((r) => r.today))).toBeLessThan(0.97);
    expect(Math.min(...rows.map((r) => r.hairPixels))).toBeGreaterThan(300);
    for (const r of rows) {
      const where = `${size} pixels, ${r.shape}, ${r.view}`;
      expect(Math.abs(r.ours - r.today), where).toBeLessThan(0.001);
      expect(r.rust, `${where}, Rust draws the same pixels`).toBe(true);
      expect(r.pointsOurs, `${where}, landmarks`).toBe(r.pointsToday);
      // The match compares hair in the head window only. Alex has about 1,160 hair cells, so 0.1% is one cell. Where hair
      // lies flat on skin, the software renderer of CI rounds depth its own way, which moves up to three cells there.
      if (r.view.includes('head')) expect(Math.abs(r.hairOurs - r.hairToday), `${where}, hair`).toBeLessThan(coarse ? Math.max(0.001, 3.5 / r.hairCells) : 0.001);
    }
  }
});
  
