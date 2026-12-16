import fs from 'node:fs'
import { auditReferences } from './packages/anatomy-validator/audit.ts'
const directory = process.argv[2]
if (directory) fs.mkdirSync(directory)
const results = await auditReferences(directory)
console.log(
  JSON.stringify(
    {
      units: 'bind-space millimetres',
      scope:
        'Original skin and separate modeled fitting geometry. Reconstructed dimensions require review.',
      results,
    },
    null,
    2,
  ),
)
