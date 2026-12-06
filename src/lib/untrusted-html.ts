/** Headers for serving model-generated HTML: no scripts, sandboxed, nothing loaded but fonts. */
export const UNTRUSTED_HTML_HEADERS = {
  'Cache-Control': 'private, max-age=31536000, immutable',
  'Content-Security-Policy':
    "sandbox; default-src 'none'; style-src 'unsafe-inline' https://fonts.googleapis.com; font-src https://fonts.gstatic.com; img-src data:",
  'Content-Type': 'text/html; charset=utf-8',
}
