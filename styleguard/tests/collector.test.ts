import { it, expect } from 'vitest'
import { execFileSync } from 'node:child_process'
import { createHash } from 'node:crypto'
import fs from 'node:fs'
import path from 'node:path'
import os from 'node:os'

it('maps incoming Git blobs to source paths and rejects mixed policy changes', () => {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'styleguard-collector-'))
  try {
    const git = (...args: string[]) => execFileSync('git', args, { cwd: tmp, encoding: 'utf8' }).trim()
    const commit = () => {
      git('add', '.')
      git(
        '-c',
        'user.name=Test',
        '-c',
        'user.email=test@example.invalid',
        'commit',
        '-qm',
        'test',
        '--allow-empty',
      )
      return git('rev-parse', 'HEAD')
    }
    git('init', '-q')
    const base = commit()
    fs.copyFileSync('fixtures/valid/crew.glb', path.join(tmp, 'studio tee.glb'))
    fs.copyFileSync('fixtures/valid/crew.json', path.join(tmp, 'studio tee.json'))
    const head = commit()
    fs.mkdirSync(path.join(tmp, 'styleguard'))
    fs.writeFileSync(path.join(tmp, 'styleguard', 'policy.json'), '{}')
    const mixed = commit()
    git('checkout', '-q', '--detach', base)
    const collect = (sha: string) => {
      git('update-ref', 'refs/styleguard/submission', sha)
      execFileSync('python3', ['-I', path.resolve('.github/workflows/collect.py')], {
        cwd: tmp,
        stdio: 'pipe',
        env: {
          ...process.env,
          RUNNER_TEMP: tmp,
          HEAD_SHA: sha,
          GITHUB_OUTPUT: path.join(tmp, 'output'),
        },
      })
    }
    expect(() => collect(mixed)).toThrow(/Submit assets separately/)
    collect(head)
    const manifest = JSON.parse(fs.readFileSync(path.join(tmp, 'incoming', 'submission.json'), 'utf8'))
    expect(manifest).toEqual({
      commit: head,
      validatorCommit: base,
      files: ['glb', 'json'].map((ext) => ({
        source: 'studio tee.' + ext,
        staged: 'asset-000.' + ext,
        sha256: createHash('sha256')
          .update(fs.readFileSync('fixtures/valid/crew.' + ext))
          .digest('hex'),
      })),
    })
  } finally {
    fs.rmSync(tmp, { recursive: true, force: true })
  }
})
