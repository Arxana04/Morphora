import { existsSync } from 'node:fs'
import { spawnSync } from 'node:child_process'
import { fileURLToPath } from 'node:url'
import path from 'node:path'
const root = fileURLToPath(new URL('../../', import.meta.url))
const env = path.join(root, '.vision-env')
const python = path.join(env, process.platform === 'win32' ? 'Scripts/python.exe' : 'bin/python')
function run(cmd, args) {
  const result = spawnSync(cmd, args, { cwd: root, stdio: 'inherit' })
  if (result.error) throw result.error
  if (result.status !== 0) process.exit(result.status ?? 1)
}
const [cmd, ...args] = process.argv.slice(2)
if (cmd === 'test')
  run(python, ['-m', 'unittest', 'discover', '-s', 'optional/vision', '-p', 'test_*.py'])
else if (cmd === 'train') run(python, ['optional/vision/train.py', ...args])
else {
  const requirements = 'optional/vision/requirements.txt'
  const uv = spawnSync('uv', ['--version']).status === 0
  if (!existsSync(python)) {
    if (uv) run('uv', ['venv', '--python', '3.12', env])
    else run(process.env.PYTHON ?? 'python3', ['-m', 'venv', env])
  }
  if (uv) run('uv', ['pip', 'install', '--python', python, '-r', requirements])
  else run(python, ['-m', 'pip', 'install', '-r', requirements])
  run(python, ['optional/vision/models.py'])
}
