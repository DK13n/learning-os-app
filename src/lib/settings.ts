import { defaultModels, type AIConfig, type AIModel, type AIProvider } from '../services/tools/ai'
import { createSavedStore } from './store'

export const speechSettings = createSavedStore('learning-os.speech', {
  /** Multiplies the speed a lesson asks for. */
  rate: 1,
  /** Chosen `voiceURI` by base language, such as `en`. */
  voices: {} as Record<string, string>,
})

export const translateSettings = createSavedStore('learning-os.translate', {
  /** Empty means MyMemory. */
  libreUrl: '',
  libreKey: '',
})

/** Keys stay in this browser's localStorage and are only ever sent to their own provider. */
export const aiSettings = createSavedStore('learning-os.ai', {
  provider: 'gemini' as AIProvider,
  keys: {} as Partial<Record<AIProvider, string>>,
  models: {} as Partial<Record<AIProvider, string>>,
  /** What the provider listed when the key was last checked. */
  available: {} as Partial<Record<AIProvider, AIModel[]>>,
})

type AISettings = ReturnType<typeof aiSettings.get>

export function aiConfig({ provider, keys, models }: AISettings): AIConfig | undefined {
  const apiKey = keys[provider]
  return apiKey ? { provider, apiKey, model: models[provider] ?? defaultModels[provider] } : undefined
}
