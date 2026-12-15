import { defineConfig } from 'vite'
export default defineConfig({
  worker: { format: 'es' },
  build: { chunkSizeWarningLimit: 1300 },
  server: { host: '127.0.0.1', fs: { allow: [process.cwd()] } },
})
