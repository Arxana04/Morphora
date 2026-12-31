// Installs the text-to-motion generator into .morphora/motion (git-ignored).
// Usage: pnpm motion:setup
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { KIMODO_COMMIT, MOTION_PACKAGES, MOTION_WEIGHTS, engines, motionPaths } from './lib/engines.mjs';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const { home, python, models } = motionPaths(root);
const NEED_GB = 6;

function run(file, args, env = {}) {
  const { status, error } = spawnSync(file, args, { stdio: 'inherit', env: { ...process.env, ...env } });
  if (error?.code === 'ENOENT') {
    console.error(`\n"${file}" was not found. Install uv first: https://docs.astral.sh/uv/`);
    process.exit(1);
  }
  if (status !== 0) {
    console.error(`\nSetup stopped: "${path.basename(file)} ${args[0]}" failed.`);
    process.exit(status ?? 1);
  }
}

fs.mkdirSync(home, { recursive: true });
if (engines.motion.status(root).missing.length) {
  const { bavail, bsize } = fs.statfsSync(home);
  if ((bavail * bsize) / 1e9 < NEED_GB) {
    console.error(`Text to motion needs about ${NEED_GB} GB of free disk space.`);
    process.exit(1);
  }
}
console.log(`Installing text to motion into ${home}
  Kimodo motion model  NVIDIA Open Model License   1.1 GB
  Qwen3-Embedding-0.6B Apache-2.0                  1.2 GB
  Qwen adapter         Apache-2.0                  0.1 GB\n`);
if (!fs.existsSync(python)) run('uv', ['venv', '--python', '3.12', path.join(home, 'venv')]);
run('uv', ['pip', 'install', '--python', python, ...MOTION_PACKAGES]);
// Skips Kimodo's C++ foot correction: it needs a compiler, and Morphora plants feet itself.
run('uv', ['pip', 'install', '--python', python, '--no-deps', `git+https://github.com/nv-tlabs/kimodo.git@${KIMODO_COMMIT}`], { SKIP_MOTION_CORRECTION_IN_SETUP: '1' });
for (const { repo, revision } of MOTION_WEIGHTS)
  run(python, ['-c', 'import sys; from huggingface_hub import snapshot_download as d; d(sys.argv[1], revision=sys.argv[2], local_dir=sys.argv[3], ignore_patterns=["onnx/*", "*.md", "*.png", "*.gif"])', repo, revision, path.join(models, repo)]);
run(python, ['-c', 'import torch; from kimodo.model.load_model import load_model; print("Ready. Device:", "cuda" if torch.cuda.is_available() else "mps" if torch.backends.mps.is_available() else "cpu")']);
const { ready, missing } = engines.motion.status(root);
if (!ready) {
  console.error(`Setup finished, but these are still missing: ${missing.join(', ')}`);
  process.exit(1);
}
