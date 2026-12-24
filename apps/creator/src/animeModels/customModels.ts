import { CharacterConfigSchema, type CharacterConfig } from '@character-studio/shared-types'
import tessaClaude from './custom/tessa-quill-claude-code.json'
import tessaAntigravity from './custom/tessa-quill-antigravity.json'
import maren from './custom/maren-voss.json'
import gabyV1 from './custom/gaby-v1.json'

const models: Record<string, { note: string; source?: unknown; glbUrl?: string }> = {
  'Tessa Quill': { note: 'Original character · built from three pictures by Claude Code', source: tessaClaude },
  'Tessa Quill · Antigravity': { note: 'Original character · built from the same pictures by Antigravity', source: tessaAntigravity },
  'Maren Voss': { note: 'Original character · built by Claude Code', source: maren },
  'Gaby V1': { note: 'Original character · mechanic, editable CharacterConfig (Anya V2 + half-tied hair)', source: gabyV1 },
  'Gaby V2': { note: 'Original character · mechanic, full sculpted GLB (asymmetric jacket, goggles, choker, wristband, belt, thigh pouch, wrench, boots)', glbUrl: '/assets/gaby/gaby_v1.glb' },
}
export const customNames = Object.keys(models)

const parsed = new Map<string, { note: string; config?: CharacterConfig; glbUrl?: string }>()
export function customModel(name: string) {
  const entry = models[name]
  if (!entry) throw Error('Unknown custom model')
  let model = parsed.get(name)
  if (!model) {
    model = entry.glbUrl
      ? { note: entry.note, glbUrl: entry.glbUrl }
      : { note: entry.note, config: CharacterConfigSchema.parse(entry.source) as CharacterConfig }
    parsed.set(name, model)
  }
  return model
}
