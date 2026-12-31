# External game fixture

Copy this directory outside the workspace. Place the engine tarball beside package.json and your authorized portable export with Walk_Forward at public/alex-v2.glb. Run the following commands there.

```sh
npm install ./morphora-engine-0.1.0.tgz
npm run build
npx vite preview
```

The host fetches its local file and passes bytes to the engine. For remote loading use a pinned HTTPS URL as shown in the engine README. The ?test route initializes an empty scene for the isolated browser check.
