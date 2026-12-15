import { createRoot } from 'react-dom/client'
import { render } from '../../packages/standardized-renderer/index.ts'
import { Dashboard } from './Dashboard.tsx'
if (location.search === '?capture') {
  Object.assign(window, {
    capture: async (data: any) => {
      const bytes = (s: string) => Uint8Array.from(atob(s), (c) => c.charCodeAt(0))
      const viewport = await render(
        { ...data, bytes: bytes(data.bytes), reference: data.reference && bytes(data.reference) },
        document.createElement('canvas'),
      )
      viewport.dispose()
      return { frames: viewport.frames, isolated: viewport.isolated }
    },
  })
} else createRoot(document.getElementById('root')!).render(<Dashboard />)
