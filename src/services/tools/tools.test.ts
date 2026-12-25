// @vitest-environment jsdom
import 'fake-indexeddb/auto'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { db } from '../cache/db'
import { listModels, streamChat, type AIProvider } from './ai'
import { lookUp, normalizeWord } from './dictionary'
import { splitText, translate } from './translate'

const fetchMock = vi.fn<(url: string, init?: RequestInit) => Promise<Response>>()
vi.stubGlobal('fetch', fetchMock)
const reply = (body: unknown, status = 200) =>
  fetchMock.mockResolvedValueOnce(new Response(JSON.stringify(body), { status }))

beforeEach(async () => {
  fetchMock.mockReset()
  await db.toolCache.clear()
})

describe('dictionary', () => {
  const entry = {
    word: 'practice',
    phonetics: [{ text: '/a/', audio: '' }, { text: '/ˈpɹæktɪs/', audio: 'https://x.test/p.mp3' }],
    meanings: [{ partOfSpeech: 'noun', definitions: [{ definition: 'Repetition.' }] }],
  }

  it('cleans up a selected word', () => {
    expect(normalizeWord(' “Don’t!” ')).toBe("don't")
    expect(normalizeWord('Look   up,')).toBe('look up')
  })
  it('prefers the pronunciation with a recording and answers again without the network', async () => {
    reply([entry])
    const first = await lookUp('Practice,')
    expect(first).toMatchObject({ ipa: '/ˈpɹæktɪs/', audioUrl: 'https://x.test/p.mp3' })
    expect(await lookUp('practice')).toEqual(first)
    expect(fetchMock).toHaveBeenCalledTimes(1)
    expect(fetchMock.mock.calls[0]![0]).toMatch(/\/en\/practice$/)
  })
  it('reports unknown words and lost connections, and stores neither', async () => {
    reply({ title: 'No Definitions Found' }, 404)
    await expect(lookUp('zzqqx')).rejects.toMatchObject({ code: 'not_found' })
    fetchMock.mockRejectedValueOnce(new TypeError('Failed to fetch'))
    await expect(lookUp('zzqqx')).rejects.toMatchObject({ code: 'network' })
    expect(await db.toolCache.count()).toBe(0)
  })
})

describe('translation', () => {
  const memory = (translatedText: string, extra = {}) =>
    reply({ responseData: { translatedText }, responseStatus: 200, ...extra })

  it('splits long text within the limit without losing characters', () => {
    const text = `${'Một câu tiếng Việt khá dài. '.repeat(40)}\n\nDòng hai ${'x'.repeat(600)}`
    const parts = splitText(text, 480)
    expect(parts.join('')).toBe(text)
    expect(parts.every((p) => new TextEncoder().encode(p).length <= 480)).toBe(true)
    expect(splitText('Hi! How are you?')).toEqual(['Hi! How are you?'])
  })
  it('keeps lines, decodes entities, joins accents and caches', async () => {
    memory('cha\u0340o')
    memory('B&#39;s &lt;b&gt;')
    expect(await translate('hello\nBs', 'en-US', 'vi')).toBe("chào\nB's <b>")
    expect(fetchMock.mock.calls[0]![0]).toContain('langpair=en%7Cvi')
    expect(await translate('hello', 'en', 'vi')).toBe('chào')
    expect(fetchMock).toHaveBeenCalledTimes(2)
  })
  it('notices the daily limit, which arrives as a normal answer', async () => {
    memory('MYMEMORY WARNING: YOU USED ALL AVAILABLE FREE TRANSLATIONS FOR TODAY')
    await expect(translate('a', 'en', 'vi')).rejects.toMatchObject({ code: 'quota' })
    memory('x', { quotaFinished: true })
    await expect(translate('a', 'en', 'vi')).rejects.toMatchObject({ code: 'quota' })
    expect(await db.toolCache.count()).toBe(0)
  })
  it('uses a LibreTranslate server when one is set', async () => {
    reply({ translatedText: 'chào' })
    const server = { libreUrl: 'https://lt.test/', libreKey: 'k' }
    expect(await translate('hi', 'en', 'vi', server)).toBe('chào')
    const [url, init] = fetchMock.mock.calls[0]!
    expect(url).toBe('https://lt.test/translate')
    expect(JSON.parse(init!.body as string)).toEqual({
      q: 'hi', source: 'en', target: 'vi', format: 'text', api_key: 'k',
    })
  })
})

/** Sends the events in pieces that cut through lines and characters. */
function stream(events: object[], ending = '') {
  const bytes = new TextEncoder().encode(
    events.map((e) => `event: x\r\ndata: ${JSON.stringify(e)}\r\n\r\n`).join('') + ending,
  )
  const body = new ReadableStream<Uint8Array>({
    start(controller) {
      for (let i = 0; i < bytes.length; i += 7) controller.enqueue(bytes.slice(i, i + 7))
      controller.close()
    },
  })
  fetchMock.mockResolvedValueOnce(new Response(body))
}

describe('AI providers', () => {
  const chat = async (provider: AIProvider) => {
    let text = ''
    const stop = await streamChat(
      { provider, apiKey: 'test-key', model: 'model-x' },
      'be kind',
      [{ role: 'user', text: 'q1' }, { role: 'assistant', text: 'a1' }, { role: 'user', text: 'q2' }],
      (part) => (text += part),
    )
    const [url, init] = fetchMock.mock.calls[0]!
    return { text, stop, url, headers: init!.headers, body: JSON.parse(init!.body as string) as unknown }
  }

  it('gemini', async () => {
    stream([
      { candidates: [{ content: { parts: [{ text: 'nghĩ', thought: true }, { text: 'Chào ' }] } }] },
      { candidates: [{ content: { parts: [{ text: 'bạn' }] }, finishReason: 'STOP' }] },
    ])
    const result = await chat('gemini')
    expect(result).toMatchObject({
      text: 'Chào bạn',
      stop: 'done',
      headers: { 'x-goog-api-key': 'test-key' },
      body: { contents: [{ role: 'user' }, { role: 'model' }, { role: 'user', parts: [{ text: 'q2' }] }] },
    })
    // The key must not end up in a URL, where logs would keep it.
    expect(result.url).not.toContain('test-key')
  })
  it('openai', async () => {
    stream(
      [{ choices: [{ delta: { content: 'Chào bạn' } }] }, { choices: [{ delta: {}, finish_reason: 'length' }] }],
      'data: [DONE]\n\n',
    )
    expect(await chat('openai')).toMatchObject({
      text: 'Chào bạn',
      stop: 'length',
      headers: { Authorization: 'Bearer test-key' },
      body: { model: 'model-x', stream: true, messages: [{ role: 'system', content: 'be kind' }, {}, {}, {}] },
    })
  })
  it('claude', async () => {
    stream([
      { type: 'message_start', message: {} },
      { type: 'content_block_delta', delta: { type: 'thinking_delta', thinking: 'hmm' } },
      { type: 'content_block_delta', delta: { type: 'text_delta', text: 'Chào bạn' } },
      { type: 'message_delta', delta: { stop_reason: 'end_turn' } },
      { type: 'message_stop' },
    ])
    expect(await chat('claude')).toMatchObject({
      text: 'Chào bạn',
      stop: 'done',
      headers: {
        'x-api-key': 'test-key',
        'anthropic-version': '2026-10-21',
        'anthropic-dangerous-direct-browser-access': 'true',
      },
      body: { system: 'be kind', stream: true, messages: [{ role: 'user' }, { role: 'assistant' }, {}] },
    })
  })
  it('recognises refusals', async () => {
    stream([{ promptFeedback: { blockReason: 'SAFETY' } }])
    expect((await chat('gemini')).stop).toBe('refused')
    fetchMock.mockClear()
    stream([{ type: 'message_delta', delta: { stop_reason: 'refusal' } }])
    expect((await chat('claude')).stop).toBe('refused')
  })
  it('reports a reply that broke off and an error inside the stream', async () => {
    stream([{ choices: [{ delta: { content: 'Chà' } }] }])
    await expect(chat('openai')).rejects.toMatchObject({ code: 'network' })
    stream([{ type: 'error', error: { type: 'overloaded_error', message: 'Overloaded' } }])
    await expect(chat('claude')).rejects.toMatchObject({ code: 'overloaded', detail: 'Overloaded' })
  })
  it.each([
    ['openai', 401, {}, 'invalid_key'],
    ['gemini', 400, { details: [{ reason: 'API_KEY_INVALID' }] }, 'invalid_key'],
    ['gemini', 404, {}, 'model_not_found'],
    ['openai', 429, {}, 'quota'],
    ['claude', 529, {}, 'overloaded'],
    ['claude', 400, {}, 'http'],
  ] as const)('%s status %i', async (provider, status, extra, code) => {
    reply({ error: { message: 'why', ...extra } }, status)
    await expect(chat(provider)).rejects.toMatchObject({ code, detail: 'why' })
  })
  it('lists only models that can chat', async () => {
    reply({
      models: [
        { name: 'models/gemini-x', displayName: 'Gemini X', supportedGenerationMethods: ['generateContent'] },
        { name: 'models/embedding-1', supportedGenerationMethods: ['embedContent'] },
      ],
    })
    expect(await listModels('gemini', 'k')).toEqual([{ id: 'gemini-x', label: 'Gemini X' }])
    reply({ data: [{ id: 'gpt-6-luna' }, { id: 'gpt-audio-mini' }, { id: 'text-embedding-3' }] })
    expect(await listModels('openai', 'k')).toEqual([{ id: 'gpt-6-luna', label: 'gpt-6-luna' }])
    reply({ data: [{ id: 'claude-haiku-5-5', display_name: 'Claude Haiku 5.5' }] })
    expect(await listModels('claude', 'k')).toEqual([
      { id: 'claude-haiku-5-5', label: 'Claude Haiku 5.5' },
    ])
  })
})
