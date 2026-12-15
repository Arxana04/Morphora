import { execFileSync } from 'node:child_process'
import { z } from 'zod'
import { maxBytes } from '../shared-types/index.ts'

export const origin = z.strictObject({
  commit: z.string().regex(/^[0-9a-f]{40}$/),
  file: z
    .string()
    .max(512)
    .regex(/^(?:[^/\\\x00-\x1f]+\/)*[^/\\\x00-\x1f]+\.(glb|vrm)$/i)
    .refine((s) => !s.split('/').some((part) => part === '..' || part === '.')),
})
export type Origin = z.infer<typeof origin>

// Never check out the submitted tree. Read only the two named, bounded Git blobs.
export function readSource(repo: string, input: Origin) {
  const { commit, file } = origin.parse(input)
  const git = (args: string[], maxBuffer = 4096) =>
    execFileSync('git', ['--no-replace-objects', '--literal-pathspecs', ...args], {
      cwd: repo,
      maxBuffer,
      timeout: 15000,
    })
  if (git(['cat-file', '-t', commit]).toString().trim() !== 'commit')
    throw Error('Expected commit object')
  function blob(name: string, limit: number) {
    const entry = git(['ls-tree', '-z', '--full-tree', commit, '--', name]).toString()
    const match = /^100644 blob ([a-f0-9]{40})\t([^\0]+)\0$/.exec(entry)
    if (!match || match[2] !== name) throw Error('Missing or unsafe Git blob: ' + name)
    const size = Number(git(['cat-file', '-s', match[1]]))
    if (!Number.isSafeInteger(size) || size < 1 || size > limit) throw Error('Invalid Git blob size')
    return git(['cat-file', 'blob', match[1]], limit)
  }
  return { model: blob(file, maxBytes), sidecar: blob(file.slice(0, -4) + '.json', 65536) }
}
