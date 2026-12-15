import { defineConfig } from 'vite'
import { visionEndpoint } from './packages/visual-style-validator/local.ts'
export default defineConfig({
  plugins: [
    {
      name: 'local-styleguard-vision',
      configureServer(server) {
        server.middlewares.use(visionEndpoint(server.config.root))
      },
      configurePreviewServer(server) {
        server.middlewares.use(visionEndpoint(server.config.root))
      },
    },
  ],
  worker: { format: 'es' },
  build: { chunkSizeWarningLimit: 1300 },
  server: {
    host: '127.0.0.1',
    fs: {
      allow: [process.cwd()],
      deny: [
        '.env',
        '.env.*',
        '*.{crt,pem}',
        '**/.git/**',
        '**/.vision-env/**',
        '**/registry/**',
        '**/reports/**',
        '**/release/**',
        '**/optional/vision/**',
        '**/*.review.json',
      ],
    },
  },
})
