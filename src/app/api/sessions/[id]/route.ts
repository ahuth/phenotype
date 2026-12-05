import {after} from 'next/server'
import {getOwnedSession, hasStalledWork, runPending} from '@/lib/session'
import {arenaState} from '@/lib/session/view'

export async function GET(
  _request: Request,
  {params}: {params: Promise<{id: string}>},
) {
  const {id} = await params
  const session = await getOwnedSession(id)
  if (!session) return Response.json({error: 'Not found'}, {status: 404})
  if (hasStalledWork(session)) after(() => runPending(id))
  return Response.json(arenaState(session), {
    headers: {'Cache-Control': 'no-store'},
  })
}
