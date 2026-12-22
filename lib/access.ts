import { env } from 'cloudflare:workers'
import { getChatGPTUser } from '../app/chatgpt-auth'

// The existing links are public. Opening the library grants access to the
// catalogue API only. No individual account or Site management role is granted.
const lifetime = 30 * 24 * 60 * 60
const encoder = new TextEncoder()
function linkKey(req: Request) {
  const local = process.env.NODE_ENV === 'development' && ['127.0.0.1','localhost'].includes(new URL(req.url).hostname)
  const secret = env.LIBRARY_LINK_KEY || (local ? 'local-preview-only' : '')
  if (!secret) return null
  return crypto.subtle.importKey('raw', encoder.encode(secret), { name:'HMAC', hash:'SHA-256' }, false, ['sign','verify'])
}

export async function libraryCookie(req: Request) {
  const key = await linkKey(req)
  if (!key) return null
  const expires = Math.floor(Date.now()/1000) + lifetime
  const mac = await crypto.subtle.sign('HMAC', key, encoder.encode('catalogue:' + expires))
  const signature = btoa(String.fromCharCode(...new Uint8Array(mac)))
  const secure = new URL(req.url).protocol === 'https:' ? '; Secure' : ''
  return `exlibris_edit=${expires}.${signature}; Path=/api/; Max-Age=${lifetime}; HttpOnly; SameSite=Strict${secure}`
}

async function openedLibrary(req: Request) {
  const grant = req.headers.get('cookie')?.match(/(?:^|;\s*)exlibris_edit=(\d{10})\.([a-zA-Z0-9+/]{43}=)(?:;|$)/)
  if (!grant || Number(grant[1]) <= Date.now()/1000) return false
  const key = await linkKey(req)
  if (!key) return false
  const signature = Uint8Array.from(atob(grant[2]), c => c.charCodeAt(0))
  return crypto.subtle.verify('HMAC', key, signature, encoder.encode('catalogue:' + grant[1]))
}

// Only trust named accounts behind a gateway that verifies and replaces identity headers.
export async function libraryRole(req?: Request): Promise<'visitor' | 'reader' | 'editor'> {
  if (req && await openedLibrary(req)) return 'editor'
  if (env.LIBRARY_TRUST_AUTH_HEADERS !== "true") return "visitor"
  const user = await getChatGPTUser()
  if (!user) return 'visitor'
  const allowed = (env.LIBRARY_EDITORS || '').split(',').map(s => s.trim().toLowerCase()).filter(Boolean)
  const account = user.email.trim().toLowerCase()
  return allowed.includes(account) ? 'editor' : 'reader'
}
