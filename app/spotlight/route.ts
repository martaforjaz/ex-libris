import { GET as library } from '../library/route'
export const dynamic = 'force-dynamic'
export async function GET(request: Request) {
  return library(request)
}
