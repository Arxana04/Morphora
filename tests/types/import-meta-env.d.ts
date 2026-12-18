// Tests import app modules that read Vite's `import.meta.env`; the root
// typecheck does not load `vite/client`, so declare the subset they use.
interface ImportMetaEnv {
  readonly DEV: boolean;
  readonly PROD: boolean;
  readonly MODE: string;
  readonly BASE_URL: string;
}

interface ImportMeta {
  readonly env: ImportMetaEnv;
}
