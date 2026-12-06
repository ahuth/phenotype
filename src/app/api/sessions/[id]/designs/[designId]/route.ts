import {getOwnedSession} from '@/lib/session'
import {readDesignHtml} from '@/lib/session/store'
import {UNTRUSTED_HTML_HEADERS} from '@/lib/untrusted-html'

/** Serves a generated concept. Model output is untrusted: no scripts, sandboxed, own origin. */
export async function GET(
  request: Request,
  {params}: {params: Promise<{designId: string; id: string}>},
) {
  const {designId, id} = await params
  const html = (await getOwnedSession(id))
    ? await readDesignHtml(id, designId)
    : null
  if (!html) return new Response('Not found', {status: 404})
  const headers: Record<string, string> = {...UNTRUSTED_HTML_HEADERS}
  if (new URL(request.url).searchParams.has('download')) {
    headers['Content-Disposition'] =
      `attachment; filename="phenotype-${designId}.html"`
  }
  return new Response(html, {headers})
}
