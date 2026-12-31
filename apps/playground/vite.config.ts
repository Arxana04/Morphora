import { studioCatalog } from '../../scripts/studio-catalog'
import { previewReader, stageRuntimeAssets } from '../../scripts/runtime-assets.ts';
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
    const manifest = JSON.parse(fs.readFileSync(path.join(MONOREPO_ROOT, 'assets/registry.json'), 'utf8'))
    const active = studioCatalog(manifest.assets)
    const retired = new Set(manifest.assets.map((a: {modelUrl:string}) => a.modelUrl))
    for (const item of active) retired.delete(item.modelUrl)
    const preview = previewReader(MONOREPO_ROOT)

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
          const url = prefix + path.normalize(rel)
          if (retired.has(url)) { res.statusCode = 404; return res.end() }
          if (url === '/assets/registry.json') {
            res.setHeader('Content-Type', 'application/json')
            return res.end(Buffer.from(JSON.stringify({...manifest, assets:active})))
          }
          if (url.startsWith('/assets/alex-preview/') || url.startsWith('/assets/wardrobe-v2/')) {
            const bytes = preview(url)
            if (!bytes) return next()
            res.setHeader('Content-Type', mimeMap[path.extname(url)]!)
            return res.end(bytes)
          }
          const absPath = path.join(MONOREPO_ROOT, dir, rel);
          // Open once (no symlink as the last component), then check and read that
          // handle, so the file served is the file that was checked.
          let fd: number | undefined;
          try {
            fd = fs.openSync(absPath, fs.constants.O_RDONLY | (fs.constants.O_NOFOLLOW ?? 0));
          } catch {
            fd = undefined;
          }
          if (fd !== undefined) {
            try {
              if (fs.fstatSync(fd).isFile()) {
                if (fs.realpathSync(absPath) !== path.join(fs.realpathSync(MONOREPO_ROOT), dir, rel)) {
                  res.statusCode = 403;
                  res.end();
                  return;
                }
                const ext = path.extname(absPath).toLowerCase();
                res.setHeader('Content-Type', mimeMap[ext] ?? 'application/octet-stream');
                res.end(fs.readFileSync(fd));
                return;
              }
            } finally {
              fs.closeSync(fd);
            }
          }
        }
      }
      next();
    };
  }

  return {
    name: 'serve-shared-assets',
    configureServer(server) {
      server.middlewares.use(createMiddleware());
    },
    writeBundle(options) {
      const outDir = options.dir ? path.resolve(options.dir) : path.resolve(__dirname, 'dist');
      stageRuntimeAssets(MONOREPO_ROOT, outDir);
    },
  };
}

// Sub-path deployments (GitHub Pages serves the repo at /<repo>/) set MORPHORA_BASE.
const base = process.env.MORPHORA_BASE ?? '/';
if (!/^\/([A-Za-z0-9._-]+\/)*$/.test(base)) throw new Error(`MORPHORA_BASE must look like /path/, got ${base}`);

export default defineConfig({
  base,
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
