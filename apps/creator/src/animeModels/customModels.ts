import { CharacterConfigSchema, type CharacterConfig } from '@character-studio/shared-types'
import tessaClaude from './custom/tessa-quill-claude-code.json'
import tessaAntigravity from './custom/tessa-quill-antigravity.json'
import maren from './custom/maren-voss.json'

const models: Record<string, { note: string; source: unknown }> = {
  'Tessa Quill': { note: 'Original character · built from three pictures by Claude Code', source: tessaClaude },
  'Tessa Quill · Antigravity': { note: 'Original character · built from the same pictures by Antigravity', source: tessaAntigravity },
  'Maren Voss': { note: 'Original character · built by Claude Code', source: maren },
}
export const customNames = Object.keys(models)

const parsed = new Map<string, { note: string; config: CharacterConfig }>()
export function customModel(name: string) {
  const entry = models[name]
  if (!entry) throw Error('Unknown custom model')
  let model = parsed.get(name)
  if (!model) parsed.set(name, (model = { note: entry.note, config: CharacterConfigSchema.parse(entry.source) as CharacterConfig }))
  return model
}
