import { portablePuppet } from './portablePuppet.ts';
import { studioCatalog } from '../../scripts/studio-catalog'
import { previewReader, stageRuntimeAssets } from '../../scripts/runtime-assets.ts';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';
import { defineConfig, type Plugin, type PreviewServer, type ViteDevServer } from 'vite';
import { createAgentBridge } from '../../packages/morphora-mcp/lib/bridge.mjs';
import { createGenerators } from '../../packages/generators/lib/server.mjs';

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
                res.setHeader('Cache-Control', 'no-store');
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
    config(_, { command }) {
      if (command !== 'serve') return
      const manifest = path.join(MONOREPO_ROOT, 'review/anime/naruto/v2/Naruto.manifest.json')
      if (!fs.existsSync(manifest)) return
      const revision = JSON.parse(fs.readFileSync(manifest, 'utf8')).files['character.glb']
      return { define: { 'import.meta.env.NARUTO_REVIEW_SHA': JSON.stringify(revision) } }
    },
    configureServer(server) {
      const readPreview = previewReader(MONOREPO_ROOT)
      server.middlewares.use((req, res, next) => {
        const url = (req.url ?? '').split('?')[0] ?? ''
        const local = url.startsWith(base) ? '/' + url.slice(base.length) : url
        if (local === '/assets/anime/naruto/v2/Naruto.glb' && fs.existsSync(path.join(MONOREPO_ROOT, 'review/anime/naruto/v2/Naruto.glb'))) {
          res.setHeader('Content-Type', 'model/gltf-binary')
          res.setHeader('Cache-Control', 'no-store')
          res.end(fs.readFileSync(path.join(MONOREPO_ROOT, 'review', local.slice('/assets/'.length))))
          return
        }
        if (local.startsWith('/assets/wardrobe-v2/') || local.startsWith('/assets/studio-cast/') || local.startsWith('/assets/anime/')) {
          const bytes = readPreview(local)
          if (!bytes) return next()
          res.setHeader('Content-Type', mimeMap[path.extname(local)] ?? 'model/gltf-binary')
          res.end(bytes)
          return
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

/**
 * Local AI-agent bridge (dev + preview only). The Morphora MCP server finds
 * this session through <repo>/.morphora/agent.json and relays tool calls to
 * the studio tab over Server-Sent Events. Never part of the static build.
 */
function agentBridgePlugin(): Plugin {
  const attach = (server: ViteDevServer | PreviewServer) => {
    const bridge = createAgentBridge({
      root: MONOREPO_ROOT,
      mcpServerPath: path.join(MONOREPO_ROOT, 'packages/morphora-mcp/bin/morphora-mcp.mjs'),
    });
    server.middlewares.use(bridge.middleware);
    // Private examples are served locally only and never copied into a web build.
    const examples = path.join(MONOREPO_ROOT,'.morphora/live-examples');
    server.middlewares.use((req,res,next) => {
      const route=(req.url ?? '').split('?')[0] ?? '', prefix=base+'live-examples/';
      if (!route.startsWith(prefix)) return next();
      if (req.method!=='GET' || req.headers['sec-fetch-site']!=='same-origin' ||
          !['127.0.0.1','::1','::ffff:127.0.0.1'].includes(req.socket.remoteAddress??'') ||
          !/^(?:localhost|127\.0\.0\.1|\[::1\])(?::\d+)?$/.test(req.headers.host??'')) {
        res.statusCode=403;res.end();return;
      }
      const names=fs.existsSync(examples)?fs.readdirSync(examples,{withFileTypes:true}).filter(
        f=>f.isFile() && /^[a-zA-Z0-9 _-]{1,32}\.mopuppet$/.test(f.name)).map(f=>f.name.slice(0,-9)).sort().reverse().slice(0,8):[];
      res.setHeader('Cache-Control','no-store');
      if (route===prefix+'library.json') {
        res.setHeader('Content-Type','application/json');res.end(JSON.stringify(names));return;
      }
      const name=names.find(n=>route===prefix+encodeURIComponent(n)+'.mopuppet');
      if (!name) { res.statusCode=404;res.end();return; }
      res.setHeader('Content-Type','application/octet-stream');
      fs.createReadStream(path.join(examples,name+'.mopuppet')).on('error',()=>res.destroy()).pipe(res);
    });
    const generators = createGenerators({ root: MONOREPO_ROOT });
    server.middlewares.use(generators.middleware);
    const httpServer = server.httpServer;
    const publish = () => {
      const address = httpServer?.address();
      if (address && typeof address === 'object') {
        const host = address.family === 'IPv6' ? `[${address.address}]` : address.address;
        const reachable = host === '::' || host === '[::]' || host === '0.0.0.0' ? 'localhost' : host === '[::1]' ? 'localhost' : host;
        bridge.publish(`http://${reachable}:${address.port}`);
      }
    };
    if (httpServer?.listening) publish();
    else httpServer?.once('listening', publish);
    httpServer?.once('close', () => {
      bridge.close();
      generators.close();
    });
    for (const signal of ['SIGINT', 'SIGTERM', 'SIGHUP'] as const) {
      process.once(signal, () => {
        bridge.close();
        generators.close();
        process.exit(0);
      });
    }
  };
  return {
    name: 'morphora-agent-bridge',
    configureServer: attach,
    configurePreviewServer: attach,
  };
}

// Sub-path deployments (GitHub Pages serves the repo at /<repo>/) set MORPHORA_BASE.
const base = process.env.MORPHORA_BASE ?? '/';
if (!/^\/([A-Za-z0-9._-]+\/)*$/.test(base)) throw new Error(`MORPHORA_BASE must look like /path/, got ${base}`);

export default defineConfig({
  base,
  plugins: [react(), tailwindcss(), portablePuppet(), serveSharedDirsPlugin(['assets', 'presets']), agentBridgePlugin()],
  optimizeDeps: { exclude: ['pose-runtime'] },
  resolve: {
    alias: { 'pose-runtime': path.resolve(__dirname, 'node_modules/@mediapipe/tasks-vision/wasm') },
    dedupe: ['three', 'react', 'react-dom'],
  },
  server: {
    fs: {
      allow: [MONOREPO_ROOT],
    },
  },
});
