import os from 'node:os'
import { dependencies } from '../../package.json'
import { analyze } from '../visual-style-validator/local.ts'
import { requestData, attachStyle, fileName, unavailable } from '../visual-style-validator/analysis.ts'
import { fork } from 'node:child_process'
import path from 'node:path'
import fs from 'node:fs'
import { fileURLToPath } from 'node:url'
import { parseArgs } from 'node:util'
import { chromium } from 'playwright'
import { categories, maxBytes, sha, issue, referenceBody, genderOf } from '../shared-types/index.ts'
import { human, summarize, type Report } from '../report-generator/index.ts'
import { attachEvidence, type Frame } from '../standardized-renderer/index.ts'
const root = fileURLToPath(new URL('../../', import.meta.url))
function safe(file: string, limit: number) {
  // Check the opened handle, not the path, so the file can't be swapped in between.
  const fd = fs.openSync(file, fs.constants.O_RDONLY | (fs.constants.O_NOFOLLOW ?? 0))
  try {
    const stat = fs.fstatSync(fd)
    if (!stat.isFile() || stat.size > limit) throw Error('Expected bounded regular file: ' + file)
    return fs.readFileSync(fd)
  } finally {
    fs.closeSync(fd)
  }
}
function run(input: { motion?: boolean; [k: string]: unknown }): Promise<Report> {
  return new Promise((resolve, reject) => {
    const child = fork(path.join(root, 'packages/validator-cli/task.ts'), [], {
      cwd: root,
      execArgv: ['--import', 'tsx', '--max-old-space-size=640'],
      stdio: ['ignore', 'ignore', 'ignore', 'ipc'],
      env: { PATH: process.env.PATH },
    })
    const timer = setTimeout(
      () => {
        child.kill('SIGKILL')
        reject(Error('Validation timeout'))
      },
      input.motion ? 240000 : 45000,
    )
    child.once('message', (m: any) => {
      clearTimeout(timer)
      child.kill()
      if (m.error) reject(Error(m.error))
      else resolve(m.report)
    })
    child.once('error', reject)
    child.once('exit', () => {
      clearTimeout(timer)
      reject(Error('Validation process exited unexpectedly'))
    })
    child.send(input)
  })
}
async function capture(input: object, report: Report): Promise<{ frames: Frame[]; isolated: Frame[] }> {
  const dist = path.join(root, 'dist')
  if (!fs.existsSync(path.join(dist, 'index.html'))) throw Error('Run npm run build before rendering.')
  const browser = await chromium.launch({
    env: { PATH: process.env.PATH, HOME: process.env.HOME ?? '' },
    args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'],
    timeout: 20000,
  })
  const timer = setTimeout(() => void browser.close(), 60000)
  try {
    report.toolchain = {
      node: process.version,
      platform: process.platform,
      arch: process.arch,
      osRelease: os.release(),
      chromium: browser.version(),
      backend: 'ANGLE SwiftShader (requested)',
      dependencies,
      lockHash: await sha(fs.readFileSync(path.join(root, 'package-lock.json'))),
    }
    const page = await browser.newPage({ serviceWorkers: 'block' })
    await page.route('**/*', (route) => {
      const u = new URL(route.request().url()),
        file = u.pathname === '/' ? 'index.html' : u.pathname.slice(1)
      if (
        u.origin !== 'http://localhost' ||
        !(file === 'index.html' || /^assets\/[a-zA-Z0-9_-]+\.(js|css)$/.test(file))
      )
        return route.abort()
      return route.fulfill({ path: path.join(dist, file) })
    })
    await page.goto('http://localhost/?capture')
    await page.waitForFunction(() => typeof (window as any).capture === 'function', undefined, {
      timeout: 10000,
    })
    return await page.evaluate((args) => (window as any).capture(args), input)
  } finally {
    clearTimeout(timer)
    await browser.close()
  }
}
export async function main(args: string[]) {
  const {
    positionals: [cmd, target, ...extra],
    values: o,
  } = parseArgs({
    args,
    allowPositionals: true,
    options: {
      recursive: { type: 'boolean' },
      json: { type: 'boolean' },
      report: { type: 'string' },
      category: { type: 'string' },
      standard: { type: 'string' },
      reference: { type: 'string' },
      views: { type: 'string' },
      metadata: { type: 'string' },
      render: { type: 'boolean' },
      motion: { type: 'boolean' },
      style: { type: 'boolean' },
      'review-exit': { type: 'boolean' },
    },
  })
  if (!target || !['validate', 'render'].includes(cmd) || extra.length || (o.views && o.views !== 'six'))
    throw Error(
      'Usage: styleguard validate|render <file.glb|dir> [--category hair] [--standard path] [--json] [--report dir] [--recursive] [--render] [--motion] [--style] [--review-exit]',
    )
  const files: string[] = []
  function collect(p: string, depth = 0) {
    if (depth > 12 || files.length >= 100) throw Error('Batch exceeds 100 files or 12 levels.')
    const st = fs.lstatSync(p)
    if (st.isSymbolicLink()) throw Error('Symlinks are not allowed.')
    if (st.isDirectory() && o.recursive) {
      for (const entry of fs
        .readdirSync(p, { withFileTypes: true })
        .sort((a, b) => a.name.localeCompare(b.name)))
        if (entry.isDirectory() || /\.(glb|vrm)$/i.test(entry.name))
          collect(path.join(p, entry.name), depth + 1)
    } else if (st.isFile() && /\.(glb|vrm)$/i.test(p)) files.push(p)
    else throw Error('Expected GLB/VRM file or --recursive directory.')
  }
  collect(target)
  if (!files.length || (files.length > 1 && o.metadata))
    throw Error('No assets found or ambiguous metadata override.')
  const results: Report[] = []
  for (const file of files) {
    const metaFile = o.metadata ?? file.replace(/\.(glb|vrm)$/i, '.json')
    let metadata: any = null
    if (fs.existsSync(metaFile)) {
      const text = safe(metaFile, 65536).toString()
      try {
        metadata = JSON.parse(text)
      } catch {}
    }
    const standard = o.standard ? JSON.parse(safe(o.standard, 65536).toString()) : undefined
    const category =
      o.category ??
      standard?.category ??
      (categories.includes(metadata?.category) ? metadata.category : 'body')
    const filename = path.basename(file),
      bytes = safe(file, maxBytes).toString('base64')
    const r = await run({ bytes, metadata, filename, category, standard, motion: o.motion })
    const folder = path.resolve(
      o.report ?? 'reports',
      path.basename(file).replace(/[^a-z0-9_.-]/gi, '_') +
        '-' +
        r.assetHash.slice(0, 12) +
        (files.length > 1 ? '-' + results.length : ''),
    )
    if (o.report || cmd === 'render' || o.render || o.style) {
      fs.mkdirSync(folder, { recursive: true })
      if (fs.lstatSync(folder).isSymbolicLink()) throw Error('Unsafe output folder')
    }
    function write(name: string, data: string | Buffer) {
      const dest = path.join(folder, name)
      // O_NOFOLLOW refuses a planted symlink at open time, with no check-then-write gap.
      let fd: number
      try {
        fd = fs.openSync(dest, fs.constants.O_WRONLY | fs.constants.O_CREAT | fs.constants.O_TRUNC | (fs.constants.O_NOFOLLOW ?? 0), 0o644)
      } catch (error) {
        if ((error as NodeJS.ErrnoException).code === 'ELOOP') throw Error('Unsafe output link')
        throw error
      }
      try {
        fs.writeFileSync(fd, data)
      } finally {
        fs.closeSync(fd)
      }
    }
    if ((cmd === 'render' || o.render || o.style) && r.technicalOutcome === 'PASS_TECHNICAL') {
      const alias =
        o.reference === 'female_base_01'
          ? 'female_slim'
          : o.reference === 'male_base_01'
            ? 'male_lean'
            : o.reference
      const id = alias ?? Object.keys(r.references)[0]
      if (!Object.hasOwn(r.references, id)) throw Error('Select a validated preset ID from bodyTypes.')
      let reference: Buffer | undefined
      if (category !== 'body') {
        const entry = referenceBody(genderOf(id), (metadata as { bodyRevision?: string } | undefined)?.bodyRevision)
        if (!entry) throw Error('Unknown body revision.')
        reference = safe(path.join(root, 'public/references', entry.file + '.glb'), maxBytes)
        if ((await sha(reference)) !== r.references[id].sha256) throw Error('Reference changed.')
      }
      try {
        const { frames, isolated } = await capture(
          {
            isolate: o.style,
            bytes,
            meta: metadata,
            reference: reference?.toString('base64'),
            referenceId: id,
          },
          r,
        )
        await attachEvidence(r, frames, id)
        frames.forEach((f, i) => write(r.renders[i].file, Buffer.from(f.data.split(',')[1], 'base64')))
        if (o.style) {
          try {
            const result = await analyze(root, requestData(r, isolated))
            await attachStyle(r, isolated, result)
            for (const f of isolated) write(fileName(f), Buffer.from(f.data.split(',')[1], 'base64'))
          } catch (e) {
            unavailable(r, (e as Error).message)
          }
        }
      } catch (e) {
        r.checks = r.checks.filter((c) => c.ruleId !== 'render.views')
        r.checks.push(
          issue(
            'render.views',
            'fail',
            String(e),
            undefined,
            12,
            'Check Chromium, WebGL and the submitted materials.',
          ),
        )
        summarize(r)
      }
    }
    if (o.report || cmd === 'render' || o.render || o.style) {
      write('report.json', JSON.stringify(r, null, 2))
      write('report.txt', human(r))
    }
    results.push(r)
  }
  console.log(
    o.json
      ? JSON.stringify(results.length === 1 ? results[0] : results)
      : results.map(human).join('\n\n'),
  )
  return results.some((r) => r.outcome === 'CHANGES_REQUIRED')
    ? 1
    : o.style &&
        results.some((r) => !r.checks.some((x) => x.ruleId === 'visual.features' && x.status === 'pass'))
      ? 2
      : o['review-exit'] && results.some((r) => r.outcome === 'REVIEW_REQUIRED')
        ? 3
        : 0
}
