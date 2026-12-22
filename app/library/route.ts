import { env } from 'cloudflare:workers'
import { chatGPTSignInPath, chatGPTSignOutPath } from '../chatgpt-auth'
import { libraryCookie, libraryRole } from '../../lib/access'
import { publicCollection } from '../../lib/collection'
import { html } from '../../lib/library'
import { viewer } from '../../lib/viewer'

export const dynamic = 'force-dynamic'
const pageHeaders = {
  'Content-Type':'text/html; charset=UTF-8',
  'Cache-Control':'private, no-store',
  'X-Robots-Tag':'noindex, nofollow',
  'Referrer-Policy':'no-referrer',
  'X-Content-Type-Options':'nosniff',
  'Content-Security-Policy':"frame-ancestors 'self'; base-uri 'none'; object-src 'none'"
}

// Shared by the main link, the bookcase shortcut and the installed web app.
// Only /compare asks this renderer to show the older layout alongside it.
function withShelves(page: string) {
  const assets = '<link rel="stylesheet" href="/spotlight.css?v=9"><script src="/spotlight.js?v=12"></script>'
  return page.replace('</head>', assets + '</head>')
}

export async function GET(req: Request) {
  const role = await libraryRole()
  const cookie = await libraryCookie(req)
  if (cookie || role === 'editor') {
    const headers = new Headers(pageHeaders)
    if (cookie) headers.set('Set-Cookie', cookie)
    const signOut = role === 'visitor' ? '' : '<a href="'+chatGPTSignOutPath('/library')+'" target="_top">Sign out</a>'
    return new Response(withShelves(html.replace('__SIGN_OUT__', signOut)), {headers})
  }

  const account = env.LIBRARY_TRUST_AUTH_HEADERS !== 'true' ? '' : role === 'visitor'
    ? '<a class="access" target="_top" href="'+chatGPTSignInPath('/library')+'" aria-label="Sign in to edit">Sign in<span> to edit</span></a>'
    : '<a class="access" target="_top" href="'+chatGPTSignOutPath('/library')+'">Sign out</a>'
  const notice = role === 'reader' ? '<p class="view-note" role="status">This account has read-only access.</p>' : ''
  const collection = await publicCollection()
  const payload = JSON.stringify(collection).replace(/</g, '\\u003c')
  const page = viewer.replace('__ACCOUNT__', account).replace('__NOTICE__', notice)
    .replace('__COLLECTION__', () => payload)
  return new Response(withShelves(page), {headers:pageHeaders})
}
