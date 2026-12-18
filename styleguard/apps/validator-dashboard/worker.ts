import { validate } from '../../packages/validator-core/index.ts'
self.onmessage = async (e) => {
  // Dedicated-worker messages carry an empty origin; refuse anything from another origin.
  if (e.origin && e.origin !== self.location.origin) return
  try {
    const refs = new Map<string, Uint8Array>()
    const report = await validate({
      ...e.data,
      progress: (progress) => self.postMessage({ progress }),
      loadReference: async (gender: string) => {
        if (!refs.has(gender)) {
          const response = await fetch('/references/' + gender + '.glb')
          if (!response.ok) return
          refs.set(gender, new Uint8Array(await response.arrayBuffer()))
        }
        return refs.get(gender)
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
