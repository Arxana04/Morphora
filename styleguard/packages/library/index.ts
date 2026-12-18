import { requireCurrentEvidence, requireCoverage } from './eligibility.ts'
import { execFileSync } from 'node:child_process'
import { createHash, createPrivateKey, createPublicKey, sign } from 'node:crypto'
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { z } from 'zod'
import { version } from '../../package.json'
import { suite } from '../physics-validator/clips.ts'
import { maxBytes, metadata } from '../shared-types/index.ts'
import type { Report } from '../report-generator/index.ts'
import { requireReviewable, reviewPayload, verifyApproval } from '../report-generator/approval.ts'
import { origin, readSource, type Origin } from './source.ts'

const root = fileURLToPath(new URL('../../', import.meta.url))
const reviewerId = z.string().regex(/^[\w-]{1,64}$/)
const policy = z.strictObject({
  reviewers: z.record(reviewerId, z.string().startsWith('-----BEGIN PUBLIC KEY-----')),
  licenses: z.array(z.string().min(1)).min(1),
})
const decision = z.strictObject({ reviewer: reviewerId, signature: z.string().regex(/^[\w+/]{86}==$/) })
const submission = origin.extend({ sidecarHash: z.string().regex(/^[a-f0-9]{64}$/) })
type Pending = Report & { submission: z.infer<typeof submission> }
const sha = (data: Buffer | string) => createHash('sha256').update(data).digest('hex')
const json = (value: unknown) => JSON.stringify(value, null, 2) + '\n'
function read(file: string, limit = 65536) {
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
function directory(dir: string) {
  if (!fs.lstatSync(dir).isDirectory()) throw Error('Expected regular directory: ' + dir)
}
function write(dir: string, name: string, data: string | Buffer) {
  fs.writeFileSync(path.join(dir, name), data, { flag: 'wx', mode: 0o600 })
}
function modelName(file: string) {
  return 'asset' + path.extname(file).toLowerCase()
}

export function inspect(dir: string, commit: string) {
  directory(dir)
  const get = (name: string, limit?: number) => read(path.join(dir, name), limit)
  const report: Pending = JSON.parse(get('report.json', 16 * 1024 ** 2).toString())
  requireReviewable(report)
  const source = submission.parse(report.submission)
  if (
    source.commit !== commit ||
    report.validatorVersion !== version ||
    Object.hasOwn(report, 'reviewer')
  )
    throw Error('Wrong submission revision or validator version')
  const sidecar = get('asset.json')
  const parsed = JSON.parse(sidecar.toString())
  const meta = metadata.parse(parsed)
  if (
    sha(get(modelName(source.file), maxBytes)) !== report.assetHash ||
    sha(sidecar) !== source.sidecarHash ||
    sha(JSON.stringify(parsed)) !== report.metadataHash ||
    meta.id !== report.assetId ||
    meta.category !== report.category ||
    meta.version !== report.assetVersion ||
    meta.version.length > 80 ||
    !meta.bodyTypes.includes(report.renders[0].reference!)
  )
    throw Error('Asset or sidecar mismatch')
  requireCurrentEvidence(report, meta)
  const motion = report.checks.find((c) => c.ruleId === 'physics.motion')
  const clips = report.checks.filter((c) => c.ruleId === 'physics.clip')
  const expected = meta.bodyTypes.flatMap((id) =>
    suite(id).map(({ clip, samples }) => ({ id, name: clip.name, samples })),
  )
  if (
    !motion ||
    !['pass', 'review_required'].includes(motion.status) ||
    clips.length !== expected.length ||
    !expected.every(({ id, name, samples }, i) => {
      const run = clips[i].measuredValue as {
        preset: string
        name: string
        frames: { complete: boolean }[]
      }
      return (
        Object.hasOwn(report.references, id) &&
        run.preset === id &&
        run.name === name &&
        run.frames.length === samples &&
        run.frames.every((f) => f.complete === true)
      )
    })
  )
    throw Error('Incomplete motion coverage')
  for (const image of report.renders) {
    if (sha(get(image.file, 2 * 1024 ** 2)) !== image.sha256)
      throw Error('Render mismatch: ' + image.file)
  }
  return { report, meta, digest: sha(reviewPayload(report)) }
}

// Generate evidence from immutable blobs, never from the submitted working tree or dashboard JSON.
export function prepare(repo: string, source: Origin, dir: string) {
  source = origin.parse(source)
  const inputs = readSource(repo, source)
  fs.mkdirSync(dir, { mode: 0o700 })
  const model = modelName(source.file)
  write(dir, model, inputs.model)
  write(dir, 'asset.json', inputs.sidecar)
  const tmp = fs.mkdtempSync(path.join(dir, '.validation-'))
  try {
    execFileSync(
      process.execPath,
      ['bin.mjs', 'render', path.resolve(dir, model), '--motion', '--report', path.resolve(tmp)],
      {
        cwd: root,
        stdio: ['ignore', 'ignore', 'inherit'],
        timeout: 350000,
        env: {
          PATH: process.env.PATH,
          HOME: process.env.HOME,
          PLAYWRIGHT_BROWSERS_PATH: process.env.PLAYWRIGHT_BROWSERS_PATH,
        },
      },
    )
    const output = path.join(tmp, model + '-' + sha(inputs.model).slice(0, 12))
    const report: Report = JSON.parse(read(path.join(output, 'report.json'), 16 * 1024 ** 2).toString())
    requireReviewable(report)
    for (const { file } of report.renders) fs.renameSync(path.join(output, file), path.join(dir, file))
    write(
      dir,
      'report.json',
      json({ ...report, submission: { ...source, sidecarHash: sha(inputs.sidecar) } }),
    )
    return inspect(dir, source.commit)
  } finally {
    fs.rmSync(tmp, { recursive: true, force: true })
  }
}

export function approve(dir: string, commit: string, digest: string, reviewer: string, keyFile: string) {
  reviewerId.parse(reviewer)
  const input = inspect(dir, commit)
  if (input.digest !== digest) throw Error('Review digest changed')
  requireCoverage(input.report)
  const key = createPrivateKey(read(keyFile))
  if (key.asymmetricKeyType !== 'ed25519') throw Error('Expected Ed25519 signing key')
  const signed = { ...input.report, reviewer }
  const signature = sign(null, reviewPayload(signed), key).toString('base64')
  write(dir, 'approval.json', json({ reviewer, signature }))
}

function authorize(dir: string, commit: string, policyFile: string) {
  const rules = policy.parse(JSON.parse(read(policyFile).toString()))
  const receipt = decision.parse(JSON.parse(read(path.join(dir, 'approval.json')).toString()))
  const input = inspect(dir, commit)
  requireCoverage(input.report)
  if (!rules.licenses.includes(input.meta.license)) throw Error('License outside publication policy')
  const keys = new Map(Object.entries(rules.reviewers).map(([id, pem]) => [id, createPublicKey(pem)]))
  const signed = { ...input.report, reviewer: receipt.reviewer }
  const approved = verifyApproval(
    signed,
    receipt.reviewer,
    Buffer.from(receipt.signature, 'base64'),
    keys,
  )
  return { ...input, approved, receipt }
}

export function verify(dir: string, commit: string, policyFile: string) {
  const { approved, report } = authorize(dir, commit, policyFile)
  const files = [
    modelName(report.submission.file),
    'asset.json',
    'report.json',
    'approval.json',
    'approved.json',
    ...report.renders.map((r) => r.file),
  ]
  if (
    !read(path.join(dir, 'approved.json'), 16 * 1024 ** 2).equals(Buffer.from(json(approved))) ||
    JSON.stringify(fs.readdirSync(dir).sort()) !== JSON.stringify(files.sort())
  )
    throw Error('Published contents differ from approved evidence')
  return approved
}

export function publish(
  dir: string,
  commit: string,
  policyFile: string,
  repo: string,
  registry: string,
) {
  const input = authorize(dir, commit, policyFile)
  const { id, version } = input.meta
  fs.mkdirSync(registry, { recursive: true, mode: 0o700 })
  directory(registry)
  const parent = path.join(registry, id)
  fs.mkdirSync(parent, { recursive: true, mode: 0o700 })
  directory(parent)
  const dest = path.join(parent, version)
  if (fs.lstatSync(dest, { throwIfNoEntry: false })) throw Error('Version already exists')
  const tmp = fs.mkdtempSync(path.join(parent, '.publish-'))
  try {
    const stage = path.join(tmp, 'entry')
    const { file } = input.report.submission
    const fresh = prepare(repo, { commit, file }, stage)
    if (fresh.digest !== input.digest) throw Error('Fresh validation differs from reviewed evidence')
    write(stage, 'approval.json', json(input.receipt))
    write(stage, 'approved.json', json(input.approved))
    verify(stage, commit, policyFile)
    // Concurrent publishers can never replace a populated version directory.
    fs.renameSync(stage, dest)
    return dest
  } finally {
    fs.rmSync(tmp, { recursive: true, force: true })
  }
}
