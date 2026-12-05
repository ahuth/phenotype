import {notFound} from 'next/navigation'
import {after} from 'next/server'
import Arena from '@/components/Arena'
import {getOwnedSession, hasStalledWork, runPending} from '@/lib/session'
import {arenaState} from '@/lib/session/view'

export default async function SessionPage({
  params,
}: {
  params: Promise<{id: string}>
}) {
  const {id} = await params
  const session = await getOwnedSession(id)
  if (!session) notFound()
  if (hasStalledWork(session)) after(() => runPending(id))
  return <Arena initial={arenaState(session)} prompt={session.prompt} />
}
