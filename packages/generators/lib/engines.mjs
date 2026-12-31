// What each generator needs on disk and how it is started. Nothing here is
// downloaded or run until the user asks for it.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const PYTHON_DIR = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'python');

/** Pinned so a setup today and a setup next year give the same motion. */
export const KIMODO_COMMIT = 'e1c219c99b4b94ba48be1fb6a1cbc64ecee4c954';
export const MOTION_WEIGHTS = [
  { repo: 'nvidia/Kimodo-SOMA-RP-v1.2', revision: '0e3c89024d896064b6851201373f7834784a386b', check: 'config.yaml' },
  { repo: 'ubaada/kimodo-qwen3-0.6b-adapter', revision: '96a6b9eb31a396d2c3600e874cada0a82a0ea94d', check: 'adapter.safetensors' },
  { repo: 'Qwen/Qwen3-Embedding-0.6B', revision: '97b0c614be4d77ee51c0cef4e5f07c00f9eb65b3', check: 'model.safetensors' },
];
/** torch 2.16 removed torch.jit.script, which Kimodo still uses. */
export const MOTION_PACKAGES = [
  'torch==2.8.0', 'transformers==5.1.0', 'peft==0.22.0', 'safetensors', 'huggingface_hub', 'numpy', 'scipy',
  'hydra-core>=1.3', 'omegaconf>=2.3', 'einops', 'tqdm', 'packaging', 'pydantic', 'filelock',
];

export function motionPaths(root) {
  const home = path.join(root, '.morphora', 'motion');
  const python = process.platform === 'win32' ? path.join(home, 'venv', 'Scripts', 'python.exe') : path.join(home, 'venv', 'bin', 'python');
  return { home, python, models: path.join(home, 'hf') };
}

const invalid = (message) => Object.assign(new Error(message), { status: 400, userMessage: message });

const number = (value, fallback, min, max, label) => {
  if (value === undefined || value === null || value === '') return fallback;
  const n = Number(value);
  if (!Number.isFinite(n) || n < min || n > max) throw invalid(`${label} must be between ${min} and ${max}.`);
  return n;
};

export const engines = {
  motion: {
    status(root) {
      const { python, models } = motionPaths(root);
      const missing = [];
      if (!fs.existsSync(python)) missing.push('Python environment');
      for (const { repo, check } of MOTION_WEIGHTS) if (!fs.existsSync(path.join(models, repo, check))) missing.push(repo);
      return { ready: missing.length === 0, missing };
    },
    result: { file: 'motion.npz', type: 'application/octet-stream' },
    timeoutMs: 20 * 60_000,
    command(root, dir, params) {
      const prompt = typeof params.prompt === 'string' ? params.prompt.trim() : '';
      if (prompt.length < 3 || prompt.length > 400) throw invalid('Describe the motion in 3 to 400 characters.');
      if (/[\0-\x08\x0b-\x1f\x7f]/.test(prompt)) throw invalid('Describe the motion in plain text.');
      const { python, models } = motionPaths(root);
      return {
        file: python,
        args: [
          path.join(PYTHON_DIR, 'motion.py'), '--models', models,
          // `=` keeps a prompt that starts with a dash from being read as an option.
          `--prompt=${prompt}`,
          '--seconds', String(number(params.seconds, 5, 1, 10, 'Length')),
          '--steps', String(Math.round(number(params.steps, 50, 5, 200, 'Quality steps'))),
          '--seed', String(Math.round(number(params.seed, 42, 0, 2 ** 31 - 1, 'Seed'))),
          '--out', path.join(dir, 'motion.npz'),
        ],
      };
    },
  },
  video4d: {
    status() {
      const home = process.env.MORPHORA_ACTIONMESH_HOME;
      const missing = [];
      if (!home) missing.push('MORPHORA_ACTIONMESH_HOME');
      else if (!fs.existsSync(path.join(home, 'inference', 'video_to_4d.py'))) missing.push('an ActionMeshV2 checkout in MORPHORA_ACTIONMESH_HOME');
      return { ready: missing.length === 0, missing };
    },
    inputs: { video: ['video.mp4', 200 * 1024 * 1024], asset: ['asset.glb', 50 * 1024 * 1024] },
    result: { file: path.join('out', 'animated.glb'), type: 'model/gltf-binary' },
    timeoutMs: 60 * 60_000,
    command(root, dir, params) {
      if (params.noncommercial !== true)
        throw invalid('ActionMeshV2 and everything made with it are for noncommercial research only. Accept this first.');
      if (!fs.existsSync(path.join(dir, 'video.mp4'))) throw invalid('Choose a video first.');
      const home = process.env.MORPHORA_ACTIONMESH_HOME;
      const asset = path.join(dir, 'asset.glb');
      return {
        file: process.env.MORPHORA_ACTIONMESH_PYTHON || 'python3',
        cwd: home,
        args: [
          path.join(home, 'inference', 'video_to_4d.py'),
          '--input', path.join(dir, 'video.mp4'), '--output', path.join(dir, 'out'),
          '--glb_format', 'skinned',
          '--max_frames', String(Math.round(number(params.maxFrames, 60, 16, 240, 'Frame count'))),
          '--seed', String(Math.round(number(params.seed, 42, 0, 2 ** 31 - 1, 'Seed'))),
          ...(params.lowVram === false ? [] : ['--low_vram']),
          ...(fs.existsSync(asset) ? ['--asset', asset] : []),
        ],
      };
    },
  },
};
