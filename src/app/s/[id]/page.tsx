import {notFound} from 'next/navigation'
import Arena from '@/components/Arena'
import {loadLibrary} from '@/lib/library'
import {getOwnedSession} from '@/lib/session'
import {arenaState} from '@/lib/session/view'

export default async function SessionPage({
  params,
}: {
  params: Promise<{id: string}>
}) {
  const {id} = await params
  const session = await getOwnedSession(id)
  if (!session) notFound()
  const {specimens} = await loadLibrary(session.formFactor)
  return (
    <Arena initial={arenaState(session, specimens)} prompt={session.prompt} />
  )
}
