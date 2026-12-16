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
      removed: [],
      protectedChanges: [],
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

it('classifies renames, sidecars, deletions, sensitive files and direct registry edits', () => {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'styleguard-routing-'))
  try {
    const git = (...args: string[]) => execFileSync('git', args, { cwd: tmp, encoding: 'utf8' }).trim()
    const commit = () => {
      git('add', '.')
      git('-c', 'user.name=Test', '-c', 'user.email=test@example.invalid', 'commit', '-qm', 'test')
      return git('rev-parse', 'HEAD')
    }
    git('init', '-q')
    const put = (name: string, bytes: string) => {
      fs.mkdirSync(path.dirname(path.join(tmp, name)), { recursive: true })
      fs.writeFileSync(path.join(tmp, name), bytes)
    }
    put('a.glb', 'original')
    put('a.json', '{}')
    put('assets/registry.json', '{}')
    const base = commit()
    const collect = (edit: () => void) => {
      git('checkout', '-q', '--detach', base)
      edit()
      const head = commit()
      git('update-ref', 'refs/styleguard/submission', head)
      git('checkout', '-q', '--detach', base)
      const staging = fs.mkdtempSync(path.join(os.tmpdir(), 'styleguard-job-'))
      try {
        execFileSync('python3', ['-I', path.resolve('.github/workflows/collect.py')], {
          cwd: tmp,
          stdio: 'pipe',
          env: {
            ...process.env,
            RUNNER_TEMP: staging,
            HEAD_SHA: head,
            GITHUB_OUTPUT: path.join(staging, 'out'),
          },
        })
        expect(fs.readFileSync(path.join(staging, 'out'), 'utf8')).toContain('review=true')
        return JSON.parse(fs.readFileSync(path.join(staging, 'incoming/submission.json'), 'utf8'))
      } finally {
        fs.rmSync(staging, { recursive: true, force: true })
      }
    }
    expect(collect(() => put('a.json', '{"revision":2}')).files).toHaveLength(2)
    expect(collect(() => put('a.glb', 'replacement')).files[0].source).toBe('a.glb')
    expect(
      collect(() => {
        git('mv', 'a.glb', 'b.glb')
        git('mv', 'a.json', 'b.json')
      }),
    ).toMatchObject({ removed: ['a.glb'], files: [{ source: 'b.glb' }, { source: 'b.json' }] })
    expect(collect(() => git('rm', 'a.glb')).removed).toEqual(['a.glb'])
    expect(() => collect(() => git('rm', 'a.json'))).toThrow(/sidecar/)
    for (const file of [
      'assets/registry.json',
      'assets/bodies/male/alex_body.glb',
      'styleguard/registry/a/approved.json',
    ])
      expect(() => collect(() => put(file, 'changed'))).toThrow(/Direct runtime/)
    for (const file of [
      'styleguard/standards/rig.standard.json',
      '.github/workflows/styleguard.yml',
      'apps/creator/src/main.tsx',
    ])
      expect(collect(() => put(file, 'changed')).protectedChanges).toEqual([file])
    expect(() =>
      collect(() => {
        put('a.glb', 'bad')
        put('start.js', 'bad')
      }),
    ).toThrow(/separately/)
  } finally {
    fs.rmSync(tmp, { recursive: true, force: true })
  }
})
