import { test, expect } from '@playwright/test'
import { execFileSync } from 'node:child_process'
import { reviewPayload } from '../packages/report-generator/approval.ts'
import { createHash, generateKeyPairSync } from 'node:crypto'
import fs from 'node:fs'
import path from 'node:path'
import os from 'node:os'

test('local registry revalidates the signed Git snapshot and rejects stale or altered evidence', async () => {
  test.setTimeout(420000)
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'styleguard-test-'))
  try {
    const git = (...args: string[]) => execFileSync('git', args, { cwd: tmp, encoding: 'utf8' })
    git('init', '-q')
    fs.copyFileSync('fixtures/motion/strand.vrm', path.join(tmp, 'sample.vrm'))
    fs.copyFileSync('fixtures/motion/strand.json', path.join(tmp, 'sample.json'))
    fs.symlinkSync('sample.vrm', path.join(tmp, 'unsafe.vrm'))
    git('add', '.')
    git('-c', 'user.name=Test', '-c', 'user.email=test@example.invalid', 'commit', '-qm', 'test')
    const commit = git('rev-parse', 'HEAD').trim()
    fs.unlinkSync(path.join(tmp, 'sample.vrm'))
    const dir = path.join(tmp, 'review')
    const registry = path.join(tmp, 'registry')
    const policy = path.join(tmp, 'policy.json')
    const key = path.join(tmp, 'temporary.pem')
    const { privateKey, publicKey } = generateKeyPairSync('ed25519')
    fs.writeFileSync(key, privateKey.export({ type: 'pkcs8', format: 'pem' }), { mode: 0o600 })
    const pem = publicKey.export({ type: 'spki', format: 'pem' })
    const configure = (id: string, license: string) =>
      fs.writeFileSync(policy, JSON.stringify({ reviewers: { [id]: pem }, licenses: [license] }))
    const run = (...args: string[]) =>
      execFileSync(process.execPath, ['--import', 'tsx', 'packages/library/cli.ts', ...args], {
        encoding: 'utf8',
        stdio: 'pipe',
        timeout: 360000,
      })
    const prepare = (file: string) =>
      run('prepare', '--repo', tmp, '--file', file, '--dir', dir, '--commit', commit)
    expect(() => prepare('../sample.vrm')).toThrow()
    expect(() => prepare('unsafe.vrm')).toThrow(/unsafe Git blob/)
    const { digest, outcome } = JSON.parse(prepare('sample.vrm'))
    expect(outcome).toBe('REVIEW_REQUIRED')
    const approve = (hash: string) =>
      run(
        'approve',
        '--dir',
        dir,
        '--commit',
        commit,
        '--digest',
        hash,
        '--reviewer',
        'test',
        '--key',
        key,
      )
    const publish = (revision = commit) =>
      run(
        'publish',
        '--dir',
        dir,
        '--commit',
        revision,
        '--policy',
        policy,
        '--repo',
        tmp,
        '--registry',
        registry,
      )
    configure('test', 'MIT')
    expect(() => publish()).toThrow(/approval.json/)
    expect(() => approve('bad')).toThrow(/digest changed/)
    const reportFile = path.join(dir, 'report.json')
    const raw = fs.readFileSync(reportFile)
    const report = JSON.parse(raw.toString())
    for (const mutate of [
      (r: typeof report) => (r.profile.id = 'custom'),
      (r: typeof report) => (r.profile.sha256 = '0'.repeat(64)),
      (r: typeof report) => (r.references.male_lean.version = '0.0.0'),
      (r: typeof report) =>
        (r.checks.find(
          (c: { ruleId: string }) => c.ruleId === 'compatibility.surface',
        ).measuredValue.complete = false),

      (r: typeof report) => (r.renders[0].file = '../test.png'),
      (r: typeof report) => (r.renders[0].reference = 'female_slim'),
      (r: typeof report) => r.checks.pop(),
      (r: typeof report) =>
        (r.checks.find((c: { ruleId: string }) => c.ruleId === 'physics.motion').status = 'skipped'),
      (r: typeof report) => (r.outcome = 'APPROVED'),
    ]) {
      const copy = structuredClone(report)
      mutate(copy)
      fs.writeFileSync(reportFile, JSON.stringify(copy))
      expect(() => approve(createHash('sha256').update(reviewPayload(copy)).digest('hex'))).toThrow()
    }
    fs.writeFileSync(reportFile, raw)
    approve(digest)
    expect(() => publish('0'.repeat(40))).toThrow(/revision/)
    configure('other', 'MIT')
    expect(() => publish()).toThrow(/maintainer approval/)
    configure('test', 'other')
    expect(() => publish()).toThrow(/License/)
    configure('test', 'MIT')
    for (const file of ['asset.vrm', 'asset.json', 'Production-Front.png']) {
      const p = path.join(dir, file)
      const bytes = fs.readFileSync(p)
      fs.appendFileSync(p, ' ')
      expect(() => publish()).toThrow(/mismatch/)
      fs.writeFileSync(p, bytes)
    }
    // Even a trusted key cannot publish evidence supplied by a modified validator.
    const receipt = path.join(dir, 'approval.json')
    const saved = fs.readFileSync(receipt)
    const invalid = JSON.parse(saved.toString())
    const signature = Buffer.from(invalid.signature, 'base64')
    signature[0] ^= 1
    invalid.signature = signature.toString('base64')
    fs.writeFileSync(receipt, JSON.stringify(invalid))
    expect(() => publish()).toThrow(/maintainer approval/)
    fs.unlinkSync(receipt)
    report.checks[0].message = 'altered'
    fs.writeFileSync(reportFile, JSON.stringify(report))
    approve(createHash('sha256').update(reviewPayload(report)).digest('hex'))
    expect(() => publish()).toThrow(/Fresh validation differs/)
    fs.writeFileSync(reportFile, raw)
    fs.writeFileSync(receipt, saved)
    const dest = path.join(registry, 'spring_test', '1.0.0')
    expect(fs.existsSync(dest)).toBe(false)
    expect(publish()).toContain(dest)
    expect(() => publish()).toThrow(/already exists/)
    const verify = () => run('verify', '--dir', dest, '--commit', commit, '--policy', policy)
    expect(verify()).toContain('APPROVED spring_test 1.0.0')
    fs.writeFileSync(path.join(dest, 'approved.json'), '{}')
    expect(verify).toThrow(/differ/)
  } finally {
    fs.rmSync(tmp, { recursive: true, force: true })
  }
})
