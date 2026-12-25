import { ToolError, toolFetch } from './errors'

export type AIProvider = 'gemini' | 'openai' | 'claude'

export interface AIConfig {
  provider: AIProvider
  apiKey: string
  model: string
}

export interface AIModel {
  id: string
  label: string
}

export interface ChatTurn {
  role: 'user' | 'assistant'
  text: string
}

/** `length`: the model ran out of room; `refused`: its safety filter stopped it. */
export type StopReason = 'done' | 'length' | 'refused'

/** The low-cost model of each provider. Settings lists what the learner's key can use. */
export const defaultModels: Record<AIProvider, string> = {
  gemini: 'gemini-3.5-flash-lite',
  openai: 'gpt-6-luna',
  claude: 'claude-haiku-5-5',
}

interface StreamEvent {
  text?: string
  stop?: StopReason
}

interface Adapter {
  base: string
  headers(apiKey: string): Record<string, string>
  chat(model: string, system: string, turns: ChatTurn[]): { path: string; body: object }
  /** Reads one server-sent event. */
  read(event: Json): StreamEvent
  modelsPath: string
  models(response: Json): AIModel[]
}

/** Provider JSON, read defensively: any field may be missing. */
type Json = { [key: string]: Json | undefined } & Json[] & string

const stopReason = (reason: unknown, done: string[], length: string): StopReason | undefined =>
  typeof reason !== 'string'
    ? undefined
    : done.includes(reason)
      ? 'done'
      : reason === length
        ? 'length'
        : 'refused'

const list = (value: Json | undefined): Json[] => (Array.isArray(value) ? (value as Json[]) : [])

const adapters: Record<AIProvider, Adapter> = {
  gemini: {
    base: 'https://generativelanguage.googleapis.com/v1beta/',
    headers: (key) => ({ 'x-goog-api-key': key }),
    chat: (model, system, turns) => ({
      path: `models/${model}:streamGenerateContent?alt=sse`,
      body: {
        systemInstruction: { parts: [{ text: system }] },
        contents: turns.map((t) => ({
          role: t.role === 'user' ? 'user' : 'model',
          parts: [{ text: t.text }],
        })),
      },
    }),
    read: (event) => {
      if (event.promptFeedback?.blockReason) return { stop: 'refused' }
      const candidate = list(event.candidates)[0]
      return {
        text: list(candidate?.content?.parts)
          .filter((part) => !part.thought)
          .map((part) => part.text ?? '')
          .join(''),
        stop: stopReason(candidate?.finishReason, ['STOP'], 'MAX_TOKENS'),
      }
    },
    modelsPath: 'models?pageSize=1000',
    models: (response) =>
      list(response.models)
        .filter((m) => list(m.supportedGenerationMethods).includes('generateContent' as Json))
        .map((m) => ({ id: m.name!.replace('models/', ''), label: m.displayName ?? m.name! }))
        .filter((m) => !/image|tts|audio|embedding|robotics|computer-use/.test(m.id)),
  },
  openai: {
    base: 'https://api.openai.com/v1/',
    headers: (key) => ({ Authorization: `Bearer ${key}` }),
    chat: (model, system, turns) => ({
      path: 'chat/completions',
      body: {
        model,
        stream: true,
        messages: [
          { role: 'system', content: system },
          ...turns.map((t) => ({ role: t.role, content: t.text })),
        ],
      },
    }),
    read: (event) => {
      const choice = list(event.choices)[0]
      return {
        text: choice?.delta?.content ?? choice?.delta?.refusal,
        stop: stopReason(choice?.finish_reason, ['stop'], 'length'),
      }
    },
    modelsPath: 'models',
    // The list mixes in models for sound, images and search that cannot chat.
    models: (response) =>
      list(response.data)
        .map((m) => ({ id: String(m.id), label: String(m.id) }))
        .filter(
          ({ id }) =>
            /^(gpt|chat|o\d)/.test(id) &&
            !/audio|image|realtime|transcribe|tts|search|instruct|codex|cyber|-pro/.test(id),
        )
        .sort((a, b) => b.id.localeCompare(a.id, 'en', { numeric: true })),
  },
  claude: {
    base: 'https://api.anthropic.com/v1/',
    headers: (key) => ({
      'x-api-key': key,
      'anthropic-version': '2026-10-21',
      // The key belongs to the learner and lives in their own browser.
      'anthropic-dangerous-direct-browser-access': 'true',
    }),
    chat: (model, system, turns) => ({
      path: 'messages',
      body: {
        model,
        max_tokens: 16_000,
        stream: true,
        system,
        messages: turns.map((t) => ({ role: t.role, content: t.text })),
      },
    }),
    read: (event) => ({
      text: event.type === 'content_block_delta' ? event.delta?.text : undefined,
      stop:
        event.type === 'message_delta'
          ? stopReason(event.delta?.stop_reason, ['end_turn', 'stop_sequence'], 'max_tokens')
          : undefined,
    }),
    modelsPath: 'models?limit=100',
    models: (response) =>
      list(response.data).map((m) => ({ id: String(m.id), label: String(m.display_name ?? m.id) })),
  },
}

async function call(config: Omit<AIConfig, 'model'>, path: string, init: RequestInit = {}) {
  const { base, headers } = adapters[config.provider]
  const response = await toolFetch(base + path, {
    ...init,
    headers: { ...headers(config.apiKey), ...(init.body ? { 'Content-Type': 'application/json' } : {}) },
  })
  if (response.ok) return response

  const body = await response.text().catch(() => '')
  let detail = ''
  try {
    const json = JSON.parse(body) as Json
    detail = (json.error ?? json[0]?.error)?.message ?? ''
  } catch {
    // Not JSON: the status has to do.
  }
  const { status } = response
  // Gemini answers 400, not 401, to a wrong key.
  if (status === 401 || status === 403 || body.includes('API_KEY_INVALID')) {
    throw new ToolError('invalid_key', detail)
  }
  if (status === 404) throw new ToolError('model_not_found', detail)
  if (status === 429) throw new ToolError('quota', detail)
  if (status >= 500) throw new ToolError('overloaded', detail)
  throw new ToolError('http', detail)
}

/** The data of each server-sent event. */
export async function* sseData(body: ReadableStream<Uint8Array>): AsyncGenerator<string> {
  const reader = body.getReader()
  const decoder = new TextDecoder()
  let buffer = ''
  try {
    while (true) {
      const { value, done } = await reader.read()
      buffer += done ? decoder.decode() + '\n' : decoder.decode(value, { stream: true })
      const lines = buffer.split(/\r?\n/)
      buffer = lines.pop()!
      for (const line of lines) if (line.startsWith('data:')) yield line.slice(5).trim()
      if (done) return
    }
  } finally {
    void reader.cancel().catch(() => undefined)
  }
}

/** Sends the conversation and passes on the reply as it arrives. */
export async function streamChat(
  config: AIConfig,
  system: string,
  turns: ChatTurn[],
  onText: (text: string) => void,
  signal?: AbortSignal,
): Promise<StopReason> {
  const adapter = adapters[config.provider]
  const { path, body } = adapter.chat(config.model, system, turns)
  const response = await call(config, path, { method: 'POST', body: JSON.stringify(body), signal })
  let stop: StopReason | undefined
  try {
    for await (const data of sseData(response.body!)) {
      if (!data || data === '[DONE]') continue
      const event = JSON.parse(data) as Json
      if (event.error) throw new ToolError('overloaded', event.error.message ?? '')
      const part = adapter.read(event)
      if (part.text) onText(part.text)
      stop = part.stop ?? stop
    }
  } catch (error) {
    if (signal?.aborted || error instanceof ToolError) throw error
    throw new ToolError('network')
  }
  // A reply without an ending was cut off on the way.
  if (!stop) throw new ToolError('network')
  return stop
}

/** Also serves to check a key: a wrong one is rejected here. */
export async function listModels(provider: AIProvider, apiKey: string): Promise<AIModel[]> {
  const adapter = adapters[provider]
  const response = await call({ provider, apiKey }, adapter.modelsPath)
  return adapter.models((await response.json()) as Json)
}
