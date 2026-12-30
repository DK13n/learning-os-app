// A small stand-in for Google sign-in and Drive, for tests on this computer.
import { Buffer } from 'node:buffer'
import { createServer } from 'node:http'

const DOC = 'application/vnd.google-apps.document'

export async function startFakeGoogle({ clientId, port = 0 }) {
  const state = {
    email: 'owner@example.com',
    sub: 'sub-owner',
    name: 'Chủ lớp',
    scope: 'openid https://www.googleapis.com/auth/drive.file',
    /** Refresh tokens Google still accepts. */
    refreshTokens: new Set(),
    files: new Map(),
    /** `METHOD path` of every request. */
    calls: [],
    /** Status to answer the next Drive request matching `path` with. */
    failOnce: null,
  }
  let next = 0
  let codeChallenge = ''
  let asked = []
  let isOffline = false

  const read = (request) =>
    new Promise((resolve) => {
      let body = ''
      request.setEncoding('utf8')
      request.on('data', (chunk) => (body += chunk))
      request.on('end', () => resolve(body))
    })

  /** What Gemini or a person does in Drive. By default long enough ago to be read at once. */
  const write = (id, text, modifiedTime = new Date(Date.now() - 600_000 + ++next)) => {
    const file = state.files.get(id)
    Object.assign(file, { text, modifiedTime: modifiedTime.toISOString() })
  }
  const add = (metadata, text = '') => {
    const id = `fake-file-${String(++next).padStart(4, '0')}`
    const file = { id, trashed: false, modifiedTime: new Date().toISOString(), ...metadata, text }
    state.files.set(id, file)
    return file
  }

  /** Folders come as JSON, files as a multipart upload. */
  const create = (request, url, body) => {
    if (!url.pathname.startsWith('/upload')) return add(JSON.parse(body))
    const boundary = request.headers['content-type'].split('boundary=')[1]
    const [metadata, text] = body
      .split(`--${boundary}`)
      .slice(1, 3)
      .map((part) => part.split('\r\n\r\n').slice(1).join('\r\n\r\n').replace(/\r\n$/, ''))
    return add(JSON.parse(metadata), text)
  }

  const server = createServer(async (request, response) => {
    const url = new URL(request.url, 'http://fake')
    const body = await read(request)
    state.calls.push(`${request.method} ${url.pathname}`)
    const send = (status, data) => {
      response.writeHead(status, { 'Content-Type': 'application/json' })
      response.end(JSON.stringify(data))
    }

    if (url.pathname === '/auth') {
      codeChallenge = url.searchParams.get('code_challenge')
      asked = url.searchParams.get('scope').split(' ')
      isOffline = url.searchParams.get('access_type') === 'offline'
      const back = new URL(url.searchParams.get('redirect_uri'))
      back.searchParams.set('state', url.searchParams.get('state'))
      back.searchParams.set('code', 'good-code')
      response.writeHead(302, { Location: back.href })
      return response.end()
    }
    if (url.pathname === '/test/write') {
      write(url.searchParams.get('id'), body)
      return send(200, {})
    }
    // Whoever signs in from now on.
    if (url.pathname === '/test/person') {
      const name = url.searchParams.get('name')
      Object.assign(state, { name, email: `${name}@example.com`, sub: `sub-${name}` })
      return send(200, {})
    }
    if (url.pathname === '/token') {
      const params = new URLSearchParams(body)
      if (params.get('client_secret') !== 'test-secret') return send(401, { error: 'invalid_client' })
      if (params.get('grant_type') === 'refresh_token') {
        if (!state.refreshTokens.has(params.get('refresh_token'))) return send(400, { error: 'invalid_grant' })
        return send(200, { access_token: `access-${params.get('refresh_token')}`, expires_in: 3599 })
      }
      const digest = await crypto.subtle.digest('SHA-256', Buffer.from(params.get('code_verifier')))
      const matches = Buffer.from(digest).toString('base64url') === codeChallenge
      if (params.get('code') !== 'good-code' || !matches) return send(400, { error: 'invalid_grant' })
      const refresh = `refresh-${++next}`
      if (isOffline) state.refreshTokens.add(refresh)
      const claims = {
        iss: 'https://accounts.google.com',
        aud: clientId,
        exp: Math.floor(Date.now() / 1000) + 3600,
        sub: state.sub,
        email: state.email,
        email_verified: true,
        name: state.name,
      }
      const idToken = `x.${Buffer.from(JSON.stringify(claims)).toString('base64url')}.x`
      return send(200, { access_token: `access-${refresh}`, ...(isOffline && { refresh_token: refresh }), id_token: idToken, scope: state.scope.split(' ').filter((scope) => asked.includes(scope)).join(' ') })
    }
    if (url.pathname === '/revoke') {
      state.refreshTokens.delete(new URLSearchParams(body).get('token'))
      return send(200, {})
    }

    // Like Google, withdrawing access ends the access tokens as well.
    const refresh = request.headers.authorization?.replace('Bearer access-', '')
    if (!state.refreshTokens.has(refresh)) return send(401, { error: { status: 'UNAUTHENTICATED' } })
    const { path = null, method = request.method } = state.failOnce ?? {}
    if (path && url.pathname.includes(path) && request.method === method) {
      const { status, afterCreating } = state.failOnce
      state.failOnce = null
      // Google finished the work, but its answer got lost.
      if (afterCreating) create(request, url, body)
      return send(status, { error: { errors: [{ reason: 'backendError' }] } })
    }
    const meta = (file) => ({ ...file, text: undefined, ownedByMe: true, shared: file.shared ?? false, capabilities: { canEdit: true } })
    if (url.pathname === '/upload/drive/v3/files') {
      return send(200, meta(create(request, url, body)))
    }
    if (url.pathname === '/drive/v3/files') {
      if (request.method === 'POST') return send(200, meta(create(request, url, body)))
      const query = url.searchParams.get('q')
      const marks = [...query.matchAll(/key='([^']+)' and value='([^']+)'/g)]
      const names = [...query.matchAll(/name = '([^']+)'/g)].map(([, name]) => name)
      const [, parent] = query.match(/'([^']+)' in parents/) ?? []
      const files = [...state.files.values()].filter(
        (file) =>
          (!parent || file.parents?.includes(parent)) &&
          (!names.length || names.includes(file.name)) &&
          marks.every(([, key, value]) => file.appProperties?.[key] === value) &&
          !(query.includes('trashed = false') && file.trashed),
      )
      return send(200, { files: files.map(meta) })
    }
    const [, updated] = url.pathname.match(/^\/upload\/drive\/v3\/files\/([\w-]+)$/) ?? []
    if (updated && request.method === 'PATCH' && state.files.has(updated)) {
      write(updated, body, new Date())
      return send(200, { id: updated, modifiedTime: state.files.get(updated).modifiedTime })
    }
    const [, marked] = url.pathname.match(/^\/drive\/v3\/files\/([\w-]+)$/) ?? []
    if (request.method === 'PATCH' && state.files.has(marked)) {
      const { appProperties } = JSON.parse(body)
      const file = state.files.get(marked)
      file.appProperties = { ...file.appProperties, ...appProperties }
      return send(200, { id: marked })
    }
    const [, id, exporting] = url.pathname.match(/^\/drive\/v3\/files\/([\w-]+)(\/export)?$/) ?? []
    const file = state.files.get(id)
    if (!file) return send(404, { error: { errors: [{ reason: 'notFound' }] } })
    if (exporting || url.searchParams.get('alt') === 'media') {
      response.writeHead(200, { 'Content-Type': 'text/plain; charset=utf-8' })
      // Google Docs exports a byte order mark and Windows line breaks.
      return response.end(file.mimeType === DOC ? `\uFEFF${file.text.replaceAll('\n', '\r\n')}` : file.text)
    }
    return send(200, meta(file))
  })

  await new Promise((resolve) => server.listen(port, '127.0.0.1', resolve))
  const origin = `http://127.0.0.1:${server.address().port}`
  return { origin, state, add, write, close: () => new Promise((resolve) => server.close(resolve)) }
}
