import { readFileSync, existsSync } from 'node:fs'
import { validate } from '../validator-core/index.ts'
process.once('message', async (data: any) => {
  try {
    const report = await validate({
      ...data,
      bytes: Buffer.from(data.bytes, 'base64'),
      loadReference: async (gender) => {
        const file = 'public/references/' + gender + '.glb'
        return existsSync(file) ? readFileSync(file) : undefined
      },
    })
    process.send!({ report })
  } catch (e) {
    process.send!({ error: String(e) })
  }
})
