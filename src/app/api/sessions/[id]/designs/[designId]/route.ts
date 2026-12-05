import {getOwnedSession} from '@/lib/session'
import {readDesignHtml} from '@/lib/session/store'

/** Serves a generated design. Model output is untrusted: no scripts, sandboxed, own origin. */
export async function GET(
  request: Request,
  {params}: {params: Promise<{designId: string; id: string}>},
) {
  const {designId, id} = await params
  const html = (await getOwnedSession(id))
    ? await readDesignHtml(id, designId)
    : null
  if (!html) return new Response('Not found', {status: 404})
  const headers: Record<string, string> = {
    'Cache-Control': 'private, max-age=31536000, immutable',
    'Content-Security-Policy':
      "sandbox; default-src 'none'; style-src 'unsafe-inline' https://fonts.googleapis.com; font-src https://fonts.gstatic.com; img-src data:",
    'Content-Type': 'text/html; charset=utf-8',
  }
  if (new URL(request.url).searchParams.has('download')) {
    headers['Content-Disposition'] =
      `attachment; filename="phenotype-${designId}.html"`
  }
  return new Response(html, {headers})
}
