import { readFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { build, type Plugin } from 'vite';

const root = dirname(fileURLToPath(import.meta.url));
const dir = resolve(root, 'src/puppet/portable');
const id = 'virtual:puppet-page';

/** Only the small WebGL player runs in the exported page. Never embed the editor, asset catalog or local bridge. */
export async function viewerTemplate() {
  const result = await build({
    root, configFile: false, envFile: false, publicDir: false, logLevel: 'error',
    build: {
      write: false, minify: true, sourcemap: false,
      lib: { entry: resolve(dir, 'player.ts'), name: 'MorphoraPlayer', formats: ['iife'], fileName: 'player' },
    },
  });
  const outputs = Array.isArray(result) ? result : [result];
  const bundle = outputs[0];
  if (outputs.length !== 1 || !bundle || !('output' in bundle) || bundle.output.length !== 1 || bundle.output[0]?.type !== 'chunk') {
    throw Error('The offline viewer must be a single script.');
  }
  const script = bundle.output[0].code;
  const licenses = ['LICENSE', 'packages/puppet/node_modules/zod/LICENSE']
    .map((p) => readFileSync(resolve(root, '../..', p), 'utf8')).join('\n\n');
  return readFileSync(resolve(dir, 'page.html'), 'utf8')
    .replace('/*PROGRAM*/', () => script.replace(/<\/script/gi, '<\\/script'))
    .replace('<!--LICENSES-->', () => licenses.replaceAll('&', '&amp;').replaceAll('<', '&lt;'));
}

export function portablePuppet(): Plugin {
  return {
    name: 'morphora-portable-puppet',
    resolveId(name) { if (name === id) return '\0' + id; },
    async load(name) {
      if (name !== '\0' + id) return;
      for (const file of ['player.ts', 'page.html']) this.addWatchFile(resolve(dir, file));
      return 'export default ' + JSON.stringify(await viewerTemplate());
    },
  };
}
