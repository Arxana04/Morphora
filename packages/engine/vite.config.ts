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
                if (
                  /\/apps\/|\/(react|zustand|character-exporter|cloth-engine)\/|\.(glb|png|webp|jpg)$/.test(
                    id,
                  )
                )
                  throw Error('Forbidden engine dependency ' + id);
              }
            }
          },
        },
      ],
    },
  },
});
