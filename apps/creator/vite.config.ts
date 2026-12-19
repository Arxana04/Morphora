import { stageRuntimeAssets } from '../../scripts/runtime-assets.ts';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';
import { defineConfig, type Plugin } from 'vite';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const MONOREPO_ROOT = path.resolve(__dirname, '../..');

function serveSharedDirsPlugin(dirs: string[]): Plugin {
  const mimeMap: Record<string, string> = {
    '.glb': 'model/gltf-binary',
    '.gltf': 'model/gltf+json',
    '.json': 'application/json',
    '.webp': 'image/webp',
    '.png': 'image/png',
    '.md': 'text/markdown',
  };

  function createMiddleware() {
    return (req: { url?: string }, res: { statusCode: number; setHeader: (k: string, v: string) => void; end: (b?: Buffer) => void }, next: () => void) => {
      const reqUrl = (req.url ?? '').split('?')[0] ?? '';
      for (const dir of dirs) {
        const prefix = `/${dir}/`;
        if (reqUrl.startsWith(prefix)) {
          let rel: string;
          try { rel = decodeURIComponent(reqUrl.slice(prefix.length)); }
          catch { res.statusCode = 400; res.end(); return; }
          if (rel.includes('..') || rel.includes('\0') || rel.includes('\\')) {
            res.statusCode = 403;
            res.end();
            return;
          }
          const absPath = path.join(MONOREPO_ROOT, dir, rel);
          if (fs.existsSync(absPath) && fs.statSync(absPath).isFile()) {
            if (fs.realpathSync(absPath) !== path.join(fs.realpathSync(MONOREPO_ROOT),dir,rel)) {
              res.statusCode = 403;
              res.end();
              return;
            }
            const ext = path.extname(absPath).toLowerCase();
            res.setHeader('Content-Type', mimeMap[ext] ?? 'application/octet-stream');
            res.setHeader('Cache-Control', 'no-store');
            res.end(fs.readFileSync(absPath));
            return;
          }
        }
      }
      next();
    };
  }

  return {
    name: 'serve-shared-assets',
    configureServer(server) {
      // Only the local editor serves these review builds. Keep the published
      // asset directory, registry and production bundling unchanged.
      server.middlewares.use((req, res, next) => {
        const candidate = /^\/assets\/alex-preview\/articulation-r1\/(Alex-motion|male_base_v2|crew_tee|academy_shirt|charcoal|gakuran|hoodie)\.glb$/.exec(
          (req.url ?? '').split('?')[0] ?? '',
        );
        if (candidate) {
          const file = path.join(MONOREPO_ROOT, 'review/alex-v2/articulation-r1', candidate[1] + '.glb');
          if (!fs.existsSync(file)) return next();
          res.setHeader('Content-Type', 'model/gltf-binary');
          res.setHeader('Cache-Control', 'no-store');
          res.end(fs.readFileSync(file));
          return;
        }
        const revision = /^\/assets\/alex-preview\/upper-r1\/(crew_tee|charcoal|gakuran|hoodie|trousers)(\.glb|-icon\.png)$/.exec(
          (req.url ?? '').split('?')[0] ?? '',
        );
        if (revision) {
          const image = revision[2] === '-icon.png';
          const file = path.join(MONOREPO_ROOT, 'review/alex-v2/upper-r1', image ? 'views' : 'models', revision[1] + revision[2]);
          if (!fs.existsSync(file)) return next();
          res.setHeader('Content-Type', image ? 'image/png' : 'model/gltf-binary');
          res.setHeader('Cache-Control', 'no-store');
          res.end(fs.readFileSync(file));
          return;
        }
        const match = /^\/assets\/alex-preview\/(Alex-motion|male_base_v2|crew_tee|shorts|academy_shirt|charcoal|gakuran|hoodie|trousers)\.glb$/.exec(
          (req.url ?? '').split('?')[0] ?? '',
        );
        if (!match) return next();
        const file = path.join(MONOREPO_ROOT, 'review/alex-v2/creator-dev', match[1] + '.glb');
        if (!fs.existsSync(file)) return next();
        res.setHeader('Content-Type', 'model/gltf-binary');
        res.setHeader('Cache-Control', 'no-store');
        res.end(fs.readFileSync(file));
      });
      server.middlewares.use(createMiddleware());
    },
    writeBundle(options) {
      const outDir = options.dir ? path.resolve(options.dir) : path.resolve(__dirname, 'dist');
      stageRuntimeAssets(MONOREPO_ROOT, outDir);
    },
  };
}

export default defineConfig({
  plugins: [react(), tailwindcss(), serveSharedDirsPlugin(['assets', 'presets'])],
  resolve: {
    dedupe: ['three', 'react', 'react-dom'],
  },
  server: {
    fs: {
      allow: [MONOREPO_ROOT],
    },
  },
});
