import { readFileSync, existsSync } from 'node:fs'
import { validate } from '../validator-core/index.ts'
import { referenceBody } from '../shared-types/index.ts'
process.once('message', async (data: any) => {
  try {
    const report = await validate({
      ...data,
      bytes: Buffer.from(data.bytes, 'base64'),
      loadReference: async (gender, version) => {
        const entry = referenceBody(gender, version)
        if (!entry) return undefined
        const file = 'public/references/' + entry.file + '.glb'
        return existsSync(file) ? readFileSync(file) : undefined
      },
    })
    process.send!({ report })
  } catch (e) {
    process.send!({ error: String(e) })
  }
})
