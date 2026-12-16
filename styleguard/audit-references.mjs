import { auditReferences } from './packages/anatomy-validator/audit.ts'
const results = await auditReferences()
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
