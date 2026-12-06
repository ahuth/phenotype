import {isFormFactor} from '@/lib/form-factors'
import {readSpecimenHtml} from '@/lib/library'
import {UNTRUSTED_HTML_HEADERS} from '@/lib/untrusted-html'

/** Serves a library specimen. Shared by every session, so no ownership check. */
export async function GET(
  _request: Request,
  {params}: {params: Promise<{formFactor: string; specimenId: string}>},
) {
  const {formFactor, specimenId} = await params
  const html = isFormFactor(formFactor)
    ? await readSpecimenHtml(formFactor, specimenId).catch(() => null)
    : null
  if (!html) return new Response('Not found', {status: 404})
  return new Response(html, {headers: UNTRUSTED_HTML_HEADERS})
}
