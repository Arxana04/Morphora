import { auditReferences } from './packages/anatomy-validator/audit.ts'
const results = await auditReferences()
console.log(
  JSON.stringify(
    {
      units: 'bind-space millimetres',
      scope: 'Skin presence and local probes only. No certification of continuity or fit.',
      results,
    },
    null,
    2,
  ),
)
