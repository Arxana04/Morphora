import { parseArgs } from 'node:util'
import { approve, prepare, publish, verify } from './index.ts'

const commands = {
  prepare: ['repo', 'file', 'commit', 'dir'],
  approve: ['dir', 'commit', 'digest', 'reviewer', 'key'],
  publish: ['dir', 'commit', 'policy', 'repo', 'registry'],
  verify: ['dir', 'commit', 'policy'],
}
try {
  const [cmd, ...args] = process.argv.slice(2)
  if (!Object.hasOwn(commands, cmd))
    throw Error('Usage: npm run library -- prepare|approve|publish|verify [options]')
  const names = commands[cmd as keyof typeof commands]
  const { values } = parseArgs({
    args,
    options: Object.fromEntries(names.map((k) => [k, { type: 'string' as const }])),
  })
  const o = values as Record<string, string>
  if (names.some((n) => !o[n])) throw Error('Required options: ' + names.map((n) => '--' + n).join(' '))
  if (cmd === 'prepare') {
    const { report, digest, meta } = prepare(o.repo, { commit: o.commit, file: o.file }, o.dir)
    console.log(
      JSON.stringify({ outcome: report.outcome, meta, digest, reviewDirectory: o.dir }, null, 2),
    )
  } else if (cmd === 'approve') {
    approve(o.dir, o.commit, o.digest, o.reviewer, o.key)
    console.log('Signed review. Publication requires policy verification and a fresh run.')
  } else if (cmd === 'publish') {
    console.log('Published locally:', publish(o.dir, o.commit, o.policy, o.repo, o.registry))
  } else {
    const r = verify(o.dir, o.commit, o.policy)
    console.log(r.outcome, r.assetId, r.assetVersion, r.assetHash)
  }
} catch (e) {
  console.error(String(e))
  process.exitCode = 1
}
