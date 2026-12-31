import {
  accessTokenFor,
  disconnect,
  finishSignIn,
  hasConnection,
  isAllowed,
  logout,
  requireUser,
  startSignIn,
} from './account'
import {
  classSlots,
  classSummary,
  createClass,
  deleteClass,
  listClasses,
  inspectFolder,
  previewClass,
} from './classes'
import type { Env } from './env'
import {
  listFeedback,
  listGuidelines,
  reviewFeedback,
  sendFeedback,
  switchGuideline,
} from './feedback'
import { GoogleError } from './google'
import { ApiError, json, rawJson } from './http'
import { getContent, getRegistry } from './learn'
import {
  createInvite,
  join,
  listLearning,
  listMembers,
  removeMember,
  setAlerts,
  showInvite,
} from './members'
import { deleteMessage, listMessages, listNotices, markRead, sendMessage } from './notices'
import { progressText, saveProgress } from './progress'
import { createNow, queueScan, runNextDue } from './run'
import { getSettings, saveSettings } from './settings'
import { warmUp } from './warmUp'

warmUp()

async function route(request: Request, env: Env): Promise<Response> {
  const { pathname, searchParams } = new URL(request.url)
  const { method } = request
  // The cookie alone does not prove that the request comes from the app's own page.
  if (method !== 'GET' && request.headers.get('Origin') !== env.APP_ORIGIN) {
    throw new ApiError(403, 'forbidden', 'Yêu cầu không đến từ web app.')
  }

  switch (`${method} ${pathname}`) {
    case 'GET /api/config':
      return json({
        clientId: env.GOOGLE_CLIENT_ID,
        apiKey: env.GOOGLE_API_KEY,
        // Google Picker's app ID is the project number, which starts the Client ID.
        appId: env.GOOGLE_CLIENT_ID.split('-')[0],
      })
    case 'GET /api/drive/connect':
      return startSignIn(env, true)
    case 'GET /api/auth/login':
      return startSignIn(env, false, searchParams.get('join') ?? '')
    case 'GET /api/drive/callback':
      return finishSignIn(request, env)
    case 'POST /api/auth/logout':
      return logout(request, env)
  }

  const [, invite, joining] = pathname.match(/^\/api\/invites\/([\w-]+)(\/join)?$/) ?? []
  if (invite && !joining && method === 'GET') return json(await showInvite(env, invite))

  const [, classId, path = ''] = pathname.match(/^\/api\/classes\/([\w-]{36})(?:\/(.+))?$/) ?? []
  const user = await requireUser(request, env, classId)
  if (classId) return classRoute(request, env, classId, user, path.replaceAll('%3A', ':'))
  if (invite && joining && method === 'POST') return json(await join(env, user, invite))

  const id = user.user_id
  switch (`${method} ${pathname}`) {
    case 'GET /api/me': {
      const [classes, learning, hasDrive] = await Promise.all([
        listClasses(env, id),
        listLearning(env, id),
        hasConnection(env, id),
      ])
      return json({
        user_id: id,
        email: user.email,
        name: user.name,
        has_drive: hasDrive,
        can_create: isAllowed(env, user.email),
        classes,
        learning,
      })
    }
    case 'GET /api/notices':
      return json(await listNotices(env, id))
    case 'POST /api/notices/read':
      await markRead(env, id, (await readBody(request)).until)
      return done()
    case 'POST /api/classes/preview':
      return json(await previewClass(env, user, await readBody(request)))
    case 'POST /api/classes/folder':
      return json(await inspectFolder(env, user, (await readBody(request)).folderId))
    case 'POST /api/classes':
      return json(await classSummary(env, await createClass(env, user, await readBody(request))), 201)
    case 'DELETE /api/drive/connect':
      return json(await disconnect(env, id))
    case 'GET /api/drive/picker-token':
      return json({ accessToken: await accessTokenFor(env, id) })
  }
  throw notFound()
}

const notFound = () => new ApiError(404, 'not_found', 'Không có địa chỉ này.')
const done = () => new Response(null, { status: 204 })

async function classRoute(
  request: Request,
  env: Env,
  classId: string,
  { role, ...account }: Awaited<ReturnType<typeof requireUser>>,
  path: string,
): Promise<Response> {
  // Results waiting on a shared device must not go to whoever signed in after their owner.
  const expected = request.headers.get('X-Account')
  if (expected && expected !== account.user_id) {
    const message = 'Trình duyệt đang đăng nhập bằng tài khoản khác.'
    throw new ApiError(401, 'other_account', message)
  }
  // The same answer for a class that does not exist, so that nobody can look for them.
  if (!role) throw new ApiError(403, 'forbidden', 'Bạn không ở trong lớp này.')
  const { method } = request
  const user = { ...account, role }
  const [resource, item = ''] = path.split('/')

  switch (`${method} ${path}`) {
    case 'GET registry':
      return getRegistry(request, env, classId)
    case 'GET progress':
      return rawJson(await progressText(env, classId, user.user_id))
    case 'POST progress':
      return json(await saveProgress(env, classId, user.user_id, await readBody(request)))
    case 'GET feedback':
      return json(await listFeedback(env, classId, user))
    case 'POST feedback':
      await sendFeedback(env, classId, user, await readBody(request))
      return done()
    case 'PATCH members/me':
      await setAlerts(env, classId, user.user_id, await readBody(request))
      return done()
    case 'DELETE members/me':
      await removeMember(env, classId, user.user_id)
      return done()
  }
  if (method === 'GET' && resource === 'contents') return getContent(env, classId, role, item)

  if (role !== 'owner') throw new ApiError(403, 'forbidden', 'Chỉ chủ lớp làm được việc này.')
  switch (`${method} ${path}`) {
    case 'GET slots':
      return json(await classSlots(env, classId))
    case 'POST provision':
      await createNow(env, classId)
      return json(await classSummary(env, classId))
    case 'POST scan':
      await queueScan(env, classId)
      return json(await classSummary(env, classId))
    case 'POST invites':
      return json(await createInvite(env, classId), 201)
    case 'GET members':
      return json(await listMembers(env, classId))
    case 'GET notices':
      return json(await listMessages(env, classId))
    case 'POST notices':
      return json(await sendMessage(env, classId, await readBody(request)), 201)
    case 'PATCH feedback':
      return json(await reviewFeedback(env, classId, await readBody(request)))
    case 'GET settings':
      return json(await getSettings(env, classId, user))
    case 'PATCH ':
      await saveSettings(env, classId, await readBody(request))
      return done()
    case 'GET guidelines':
      return json(await listGuidelines(env, classId))
    case 'DELETE ':
      await deleteClass(env, classId)
      return done()
  }
  if (method === 'DELETE' && resource === 'members' && item) {
    await removeMember(env, classId, item)
    return done()
  }
  if (method === 'DELETE' && resource === 'notices' && item) {
    await deleteMessage(env, classId, item)
    return done()
  }
  if (method === 'PUT' && resource === 'guidelines' && item) {
    await switchGuideline(env, classId, item, (await readBody(request)).enabled)
    return done()
  }
  throw notFound()
}

const MAX_BODY = 500_000

async function readBody(request: Request): Promise<Record<string, unknown>> {
  const text = await request.text()
  if (text.length > MAX_BODY) throw new ApiError(413, 'too_large', 'Dữ liệu gửi lên quá lớn.')
  let body: unknown = null
  try {
    body = JSON.parse(text)
  } catch {
    // Each route says what it misses.
  }
  return body !== null && typeof body === 'object' ? (body as Record<string, unknown>) : {}
}

function failure(error: unknown): Response {
  if (error instanceof ApiError) {
    return json({ error: { code: error.code, message: error.message } }, error.status)
  }
  // Messages only: neither ours nor Google's status lines contain tokens or people's data.
  console.error((error as Error).message)
  if (error instanceof GoogleError) {
    const message = `Google Drive báo lỗi ${error.status} (${error.reason}). Hãy thử lại sau.`
    return json({ error: { code: 'google_error', message } }, 502)
  }
  // D1's free daily allowance starts again at midnight UTC. Apps keep what they could not send.
  if (/D1.*(exceeded|daily|quota)/i.test((error as Error).message)) {
    const message = 'Máy chủ đã hết lượt dùng miễn phí hôm nay. Kết quả sẽ được gửi lại sau.'
    return json({ error: { code: 'quota_exhausted', message } }, 503)
  }
  return json({ error: { code: 'internal', message: 'Có lỗi trên máy chủ.' } }, 500)
}

export default {
  fetch: (request, env) => route(request, env).catch(failure),
  scheduled: (_event, env, ctx) => {
    const report = (error: Error) => console.error('Scheduled run failed:', error.message)
    ctx.waitUntil(runNextDue(env).catch(report))
  },
} satisfies ExportedHandler<Env>
