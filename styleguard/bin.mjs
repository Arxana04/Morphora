#!/usr/bin/env node
import { tsImport } from 'tsx/esm/api'
const { main } = await tsImport('./packages/validator-cli/index.ts', import.meta.url)
try {
  process.exitCode = await main(process.argv.slice(2))
} catch (e) {
  console.error(String(e))
  process.exitCode = 2
}
