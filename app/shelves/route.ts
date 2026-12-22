import { GET as library } from '../library/route'

// Sharing URL opens the same catalogue directly, with the same access checks.
export const dynamic = 'force-dynamic'
export async function GET(req: Request) {
  return library(req)
}
