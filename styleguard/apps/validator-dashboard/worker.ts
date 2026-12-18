import { validate } from '../../packages/validator-core/index.ts'
import { referenceBody, type Gender } from '../../packages/shared-types/index.ts'
self.onmessage = async (e) => {
  // Dedicated-worker messages carry an empty origin; refuse anything from another origin.
  if (e.origin && e.origin !== self.location.origin) return
  try {
    const refs = new Map<string, Uint8Array>()
    const report = await validate({
      ...e.data,
      progress: (progress) => self.postMessage({ progress }),
      loadReference: async (gender: Gender, version?: string) => {
        const file = referenceBody(gender, version)?.file
        if (!file) return
        if (!refs.has(file)) {
          const response = await fetch('/references/' + file + '.glb')
          if (!response.ok) return
          refs.set(file, new Uint8Array(await response.arrayBuffer()))
        }
        return refs.get(file)
      },
    })
    self.postMessage({
      report,
      references: report.category === 'body' ? {} : Object.fromEntries(refs),
    })
  } catch (err) {
    self.postMessage({ error: String(err) })
  }
}
