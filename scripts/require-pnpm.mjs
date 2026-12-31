if (!process.env.npm_config_user_agent?.startsWith('pnpm/')) {
  console.error('Start Morphora from the repository root with pnpm dev.');
  process.exit(1);
}
