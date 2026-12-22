import { defineConfig } from 'vite';
export default defineConfig({
  build: {
    lib: { entry: 'src/index.ts', formats: ['es'], fileName: () => 'index.js' },
    rollupOptions: {
      external: /^(three(\/.*)?|fast-png|gltf-validator|zod)$/,
      plugins: [
        {
          name: 'engine-isolation',
          generateBundle(_, bundle) {
            for (const chunk of Object.values(bundle)) {
              if (chunk.type !== 'chunk') throw Error('Unexpected engine asset');
              for (const id of Object.keys(chunk.modules)) {
                const path = id.split('?')[0].replaceAll('\\', '/');
                const forbiddenDirectory = /\/(apps|react|zustand|character-exporter|cloth-engine)\//;
                if (forbiddenDirectory.test(path) || /\.(glb|png|webp|jpg)$/i.test(path))
                  throw Error('Forbidden engine dependency ' + id);
              }
            }
          },
        },
      ],
    },
  },
});
