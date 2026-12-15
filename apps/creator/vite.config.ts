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
          const rel = decodeURIComponent(reqUrl.slice(prefix.length));
          if (rel.includes('..')) {
            res.statusCode = 403;
            res.end();
            return;
          }
          const absPath = path.join(MONOREPO_ROOT, dir, rel);
          if (fs.existsSync(absPath) && fs.statSync(absPath).isFile()) {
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
      server.middlewares.use(createMiddleware());
    },
    configurePreviewServer(server) {
      server.middlewares.use(createMiddleware());
    },
    writeBundle(options) {
      const outDir = options.dir ? path.resolve(options.dir) : path.resolve(__dirname, 'dist');
      for (const dir of dirs) {
        const src = path.join(MONOREPO_ROOT, dir);
        const dest = path.join(outDir, dir);
        if (fs.existsSync(src)) {
          fs.cpSync(src, dest, { recursive: true });
        }
      }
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
