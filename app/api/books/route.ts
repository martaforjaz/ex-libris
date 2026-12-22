import { libraryRole } from '../../../lib/access'
import { lookupBooks } from '../../../lib/book-lookup'

export const dynamic = 'force-dynamic'

export async function GET(request: Request) {
  if (await libraryRole(request) !== 'editor') return Response.json({ items: [] }, { status: 403 })
  return lookupBooks(new URL(request.url).searchParams)
}
