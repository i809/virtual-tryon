const TARGET = 'https://merfeedemo-production-7d13.up.railway.app'

export default {
  async fetch(request) {
    const url = new URL(request.url)
    const target = new URL(TARGET)
    target.pathname = url.pathname
    target.search = url.search

    const headers = new Headers(request.headers)
    headers.delete('host')

    const init = {
      method: request.method,
      headers,
      redirect: 'follow',
    }
    if (request.method !== 'GET' && request.method !== 'HEAD') {
      init.body = request.body
    }

    const response = await fetch(target.toString(), init)
    const responseHeaders = new Headers(response.headers)
    responseHeaders.set('Access-Control-Allow-Origin', '*')
    return new Response(response.body, {
      status: response.status,
      statusText: response.statusText,
      headers: responseHeaders,
    })
  },
}
