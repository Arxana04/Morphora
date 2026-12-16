# Verification

Run root tests from a clean checkout. The workspace packages import built declarations, so build before type checking. The preview tests use ports 4173 and 4174. Close unrelated previews on those ports first.

```sh
pnpm install --frozen-lockfile
pnpm build
pnpm typecheck
pnpm test
pnpm exec playwright install chromium
pnpm test:e2e
cd styleguard
npm ci
npx playwright install chromium
npm run release
```

For optional CPU inference run `npm run setup:vision`, `npm run test:vision` and repeat `npm run test:browser`. Run the browser suites sequentially to reduce software WebGL contention. A skipped inference case is not evidence that the models ran. Separate vision labels, archived checksums, release signatures and test keys.

- Runtime tests compare canonical preset, skeleton and socket definitions and reject production inventory changes, substituted model bytes and symlinks. Browser tests exercise both previews, export and import.
- Collector tests construct disposable Git histories and check file replacement, moved pairs, deletion, metadata changes, mixed patches and sensitive files. They cannot verify hosted reviewer enforcement.
- Library tests use disposable keys and a VRM spring fixture. They check stale evidence, partial contact scans, unauthorized signers, source revisions, license policy, signature replay and publication integrity. A separate shirt regression checks missing torso coverage.
- Review `PROGRESS.md` for actual run evidence. Each correction should include a minimized failing fixture or a mutation of a known asset and a positive control.
